using System.IO.Ports;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Text.RegularExpressions;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.GenericAttributeProfile;
using Windows.Devices.Enumeration;
using Windows.Devices.SerialCommunication;

namespace Keyloom;

record Device(string Id, string Label, string Kind);

/// <summary>An open byte pipe to one keyboard. Closed fires once, however the link ends.</summary>
abstract class Link : IDisposable
{
    int closed;
    public event Action<byte[]>? Data;
    public event Action? Closed;
    public abstract Task Write(byte[] data);
    protected abstract void Release();
    protected void Receive(byte[] data) => Data?.Invoke(data);

    public void Dispose()
    {
        if (Interlocked.Exchange(ref closed, 1) != 0) return;
        Release();
        Closed?.Invoke();
    }
}

static partial class Devices
{
    [GeneratedRegex(@"_([0-9a-fA-F]{12})[\\#]")]
    private static partial Regex Address();

    [GeneratedRegex(@"\((COM\d+)\)")]
    private static partial Regex ComPort();

    /// <summary>Lists Bluetooth keyboards connected right now that offer the Studio service, and USB serial ports. Paired keyboards that are off or away are left out. Doesn't connect to anything.</summary>
    public static async Task<List<Device>> List()
    {
        var found = new List<Device>();
        var services = await DeviceInformation.FindAllAsync(GattDeviceService.GetDeviceSelectorFromUuid(BluetoothLink.Service));
        foreach (var id in services.Select(s => Address().Match(s.Id)).Where(m => m.Success).Select(m => m.Groups[1].Value.ToUpperInvariant()).Distinct())
        {
            using var device = await BluetoothLEDevice.FromBluetoothAddressAsync(Convert.ToUInt64(id, 16));
            if (device?.ConnectionStatus == BluetoothConnectionStatus.Connected)
                found.Add(new(id, device.Name, "ble"));
        }
        foreach (var port in await DeviceInformation.FindAllAsync(SerialDevice.GetDeviceSelector()))
        {
            var com = ComPort().Match(port.Name);
            if (com.Success && port.Id.Contains("USB#VID", StringComparison.OrdinalIgnoreCase))
                found.Add(new(com.Groups[1].Value, port.Name, "usb"));
        }
        return found;
    }

    public static async Task<Link> Open(string kind, string id) =>
        kind == "ble" ? await BluetoothLink.Open(Convert.ToUInt64(id, 16)) : new UsbLink(id);
}

sealed class UsbLink : Link
{
    readonly SerialPort port;

    public UsbLink(string name)
    {
        port = new SerialPort(name, 12500) { DtrEnable = true, RtsEnable = true, WriteTimeout = 3000 };
        try
        {
            port.Open();
        }
        catch (Exception e) when (e is UnauthorizedAccessException or IOException)
        {
            port.Dispose();
            throw new IOException($"Couldn't open {name}. Close any other app using the keyboard, then try again.", e);
        }
        _ = ReadLoop();
    }

    async Task ReadLoop()
    {
        await Task.Yield();
        var buffer = new byte[1024];
        try
        {
            int n;
            while ((n = await port.BaseStream.ReadAsync(buffer).ConfigureAwait(false)) > 0) Receive(buffer[..n]);
        }
        catch (Exception e) when (e is IOException or OperationCanceledException or InvalidOperationException or UnauthorizedAccessException)
        {
            // Unplugged or closed.
        }
        Dispose();
    }

    public override Task Write(byte[] data) => port.BaseStream.WriteAsync(data).AsTask();

    protected override void Release()
    {
        try { port.Dispose(); } catch (IOException) { /* already unplugged */ }
    }
}

sealed class BluetoothLink : Link
{
    public static readonly Guid Service = new("00000000-0196-6107-c967-c5cfb1c2482a");
    static readonly Guid Rpc = new("00000001-0196-6107-c967-c5cfb1c2482a");

    readonly BluetoothLEDevice device;
    GattDeviceService? service;
    GattCharacteristic? rpc;

    BluetoothLink(BluetoothLEDevice device) => this.device = device;

    public static async Task<Link> Open(ulong address)
    {
        var device = await BluetoothLEDevice.FromBluetoothAddressAsync(address)
            ?? throw new IOException("Windows no longer knows that keyboard. Pair it again in Bluetooth settings.");
        var link = new BluetoothLink(device);
        try
        {
            await link.Start();
            return link;
        }
        catch
        {
            link.Dispose();
            throw;
        }
    }

    async Task Start()
    {
        var services = await device.GetGattServicesForUuidAsync(Service, BluetoothCacheMode.Uncached);
        if (services.Status == GattCommunicationStatus.Unreachable)
            throw new IOException($"Couldn't reach {device.Name}. Turn it on, and switch it to the Bluetooth profile for this computer.");
        service = services.Services.FirstOrDefault()
            ?? throw new IOException($"{device.Name} doesn't offer ZMK Studio over Bluetooth.");
        var found = await service.GetCharacteristicsForUuidAsync(Rpc, BluetoothCacheMode.Uncached);
        rpc = found.Characteristics.FirstOrDefault()
            ?? throw new IOException($"Windows couldn't open the Studio connection on {device.Name} ({found.Status}). Close any other app using it, then try again.");

        rpc.ValueChanged += OnValue;
        var mode = rpc.CharacteristicProperties.HasFlag(GattCharacteristicProperties.Indicate)
            ? GattClientCharacteristicConfigurationDescriptorValue.Indicate
            : GattClientCharacteristicConfigurationDescriptorValue.Notify;
        var status = await rpc.WriteClientCharacteristicConfigurationDescriptorAsync(mode);
        if (status != GattCommunicationStatus.Success)
            throw new IOException($"{device.Name} refused the connection ({status}). Try removing it from Bluetooth settings and pairing again.");
        device.ConnectionStatusChanged += OnStatus;
    }

    void OnValue(GattCharacteristic _, GattValueChangedEventArgs e) => Receive(e.CharacteristicValue.ToArray());

    void OnStatus(BluetoothLEDevice d, object _)
    {
        if (d.ConnectionStatus == BluetoothConnectionStatus.Disconnected) Dispose();
    }

    public override async Task Write(byte[] data)
    {
        var target = rpc!;
        var option = target.CharacteristicProperties.HasFlag(GattCharacteristicProperties.WriteWithoutResponse)
            ? GattWriteOption.WriteWithoutResponse
            : GattWriteOption.WriteWithResponse;
        // 20 bytes fits the smallest Bluetooth packet size and the firmware's small receive buffer.
        foreach (var part in data.Chunk(20))
        {
            var status = await target.WriteValueAsync(part.AsBuffer(), option);
            if (status != GattCommunicationStatus.Success) throw new IOException($"Sending to {device.Name} failed ({status}).");
        }
    }

    protected override void Release()
    {
        device.ConnectionStatusChanged -= OnStatus;
        if (rpc != null) rpc.ValueChanged -= OnValue;
        // Disposing the service is what lets Windows drop our subscription; the keyboard itself stays connected for typing.
        service?.Dispose();
        device.Dispose();
    }
}
