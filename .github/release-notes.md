**Windows 10 (2004 or newer) and 11, 64-bit**
- `windows-setup.exe`: installer. No administrator rights needed.
- `windows-portable.exe`: a single file, run it from anywhere.

Connects over Bluetooth or USB. Pair the keyboard in Windows settings first; it shows up in Keyloom while it is connected. The files aren't code-signed, so Windows may warn before the first run.

**Linux**
- `linux-portable.tar.gz`: unpack and run `./keyloom`, or `./keyloom --install` to add it to your applications menu. Needs python3 and Chrome, Chromium, Edge or Brave.

The keyboard's firmware must have ZMK Studio support turned on. This is an early release that hasn't been tried on many keyboards, so check your changes before saving them.
