# VTOP Attendance Widget

An iPhone home screen widget that shows your VIT Chennai attendance from VTOP. It runs in the free [Scriptable](https://scriptable.app) app.

![Widget preview with made-up marks](widget%20preview.png)

## What it shows

- Attendance percentage for each course, and overall
- How many classes you can skip and stay at 75% or above, or how many you must attend to get back to 75%
- Red: below 75%. Yellow: 75% or above, but you can't skip any. Green: safe to skip at least one.

Small, medium and large widgets show as many courses as fit. Tap the widget to see the full list.

## Set up

1. Install Scriptable from the App Store.
2. Create a new script named `VTOP Attendance` and paste in all the code from [`VTOP Attendance.js`](VTOP%20Attendance.js).
3. Tap **Run**, then **VTOP login**, and save your VTOP username and password.
4. Tap **Fetch my attendance**. On VTOP's page, type the CAPTCHA, log in, and tap **Close** when your VTOP home page appears.
5. Choose your semester and academic calendar.
6. On the home screen, add a Scriptable widget. Touch and hold it, tap **Edit Widget**, and choose `VTOP Attendance` as the script.

## Refresh

Tap **↻ Refresh** on the widget (not available on the small size). Scriptable opens briefly to fetch the new numbers. If VTOP has logged you out, you need to type the CAPTCHA again. iOS may take a few minutes to redraw the widget.

## Privacy

Your login is kept only in the iPhone Keychain and is used only on VTOP's own login page. Attendance data is saved on your phone.

## Credits

VTOP endpoints, table layouts and the slot map are based on [UniCC](https://github.com/Arya4930/UniCC) ([MIT License](UniCC%20LICENSE.txt)).

This is an unofficial project, not affiliated with VIT.
