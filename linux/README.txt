Keyloom for Linux

Run:        ./keyloom
Install:    ./keyloom --install     (adds it to your applications menu, no root needed)
Uninstall:  ~/.local/share/keyloom/keyloom --uninstall

Needs python3 and one of Chrome, Chromium, Edge or Brave.

USB: if the port can't be opened, add yourself to the serial group, then log out and in:
  sudo usermod -aG dialout "$USER"      (Debian, Ubuntu, Fedora)
  sudo usermod -aG uucp "$USER"         (Arch)
Browsers installed as a Snap or Flatpak may be blocked from USB devices.
