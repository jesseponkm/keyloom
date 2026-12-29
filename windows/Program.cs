using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Keyloom;

static class Program
{
    [STAThread]
    static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new MainWindow());
    }
}

sealed class MainWindow : Form
{
    const string Origin = "https://keyloom.invalid/";
    static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    readonly WebView2 view = new() { Dock = DockStyle.Fill };
    Link? link;
    int linkId;

    public MainWindow()
    {
        var dark = IsWindowsDark();
        Text = "Keyloom";
        Icon = Icon.ExtractAssociatedIcon(Environment.ProcessPath!);
        AutoScaleMode = AutoScaleMode.Dpi;
        ClientSize = new Size(1240, 800);
        MinimumSize = new Size(820, 560);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = view.DefaultBackgroundColor = dark ? Color.FromArgb(0x11, 0x1b, 0x1d) : Color.FromArgb(0xe4, 0xe9, 0xe5);
        Controls.Add(view);
        int on = dark ? 1 : 0;
        DwmSetWindowAttribute(Handle, 20 /* dark title bar */, ref on, sizeof(int));
    }

    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        try
        {
            await StartView();
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, $"Keyloom couldn't start its window. Check that Microsoft Edge WebView2 is installed.\n\n{ex.Message}", "Keyloom");
            Close();
        }
    }

    async Task StartView()
    {
        var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Keyloom");
        await view.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null, data));
        var core = view.CoreWebView2;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;

        core.AddWebResourceRequestedFilter(Origin + "*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, e) => e.Response = Serve(core.Environment, e.Request.Uri);
        core.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            if (e.Uri.StartsWith("https://")) Process.Start(new ProcessStartInfo(e.Uri) { UseShellExecute = true });
        };
        // Only our own page may ever reach the keyboard bridge.
        core.NavigationStarting += (_, e) => e.Cancel = !e.Uri.StartsWith(Origin);
        core.WebMessageReceived += OnMessage;
        core.Navigate(Origin + "index.html");
    }

    static CoreWebView2WebResourceResponse Serve(CoreWebView2Environment env, string uri)
    {
        var path = new Uri(uri).AbsolutePath.TrimStart('/');
        var body = Assembly.GetExecutingAssembly().GetManifestResourceStream("ui/" + path);
        if (body == null) return env.CreateWebResourceResponse(null, 404, "Not Found", "");
        var type = Path.GetExtension(path) switch
        {
            ".html" => "text/html; charset=utf-8",
            ".js" => "text/javascript",
            ".css" => "text/css",
            ".svg" => "image/svg+xml",
            ".woff2" => "font/woff2",
            ".webmanifest" => "application/manifest+json",
            _ => "application/octet-stream",
        };
        return env.CreateWebResourceResponse(body, 200, "OK", $"Content-Type: {type}\nCache-Control: no-cache");
    }

    record Call(int Id, string Cmd, string? Kind, string? Device, int Link, string? Data);

    async void OnMessage(object? _, CoreWebView2WebMessageReceivedEventArgs e)
    {
        var call = JsonSerializer.Deserialize<Call>(e.WebMessageAsJson, Json)!;
        try
        {
            Post(new { id = call.Id, result = await Run(call) });
        }
        catch (Exception ex)
        {
            Post(new { id = call.Id, error = ex.Message });
        }
    }

    async Task<object?> Run(Call call)
    {
        switch (call.Cmd)
        {
            case "list":
                return await Devices.List();
            case "open":
                link?.Dispose();
                link = null;
                var opened = await Devices.Open(call.Kind!, call.Device!);
                if (IsDisposed)
                {
                    opened.Dispose();
                    return null;
                }
                var id = ++linkId;
                link = opened;
                opened.Data += bytes => OnUi(() => Post(new { link = id, data = Convert.ToBase64String(bytes) }));
                opened.Closed += () => OnUi(() => Post(new { link = id, closed = true }));
                return id;
            case "write" when link != null && call.Link == linkId:
                await link.Write(Convert.FromBase64String(call.Data!));
                return null;
            case "write":
                throw new IOException("The keyboard is disconnected.");
            case "close":
                if (call.Link == linkId) link?.Dispose();
                return null;
            default:
                throw new ArgumentException("Unknown command " + call.Cmd);
        }
    }

    void Post(object message)
    {
        if (!IsDisposed) view.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(message, Json));
    }

    void OnUi(Action action)
    {
        try { BeginInvoke(action); } catch (InvalidOperationException) { /* window already gone */ }
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        link?.Dispose();
        base.OnFormClosed(e);
    }

    static bool IsWindowsDark() =>
        Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) is 0;

    [DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
}
