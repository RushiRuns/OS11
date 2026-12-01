// Loaded into the test copy before the app starts, so that a screenshot run does not interrupt you:
// its windows are completely see-through, let every click pass to what is behind them, never take the
// keyboard, stay off the taskbar, and the copy claims no global shortcuts. They stay on the screen on
// purpose: a hidden window is not drawn, and one placed outside the screen left panels empty in pictures.
const { app, BrowserWindow, globalShortcut } = require('electron');

const proto = BrowserWindow.prototype;
const { showInactive, setOpacity, setIgnoreMouseEvents, setFocusable } = proto;

function showUnseen() {
  setOpacity.call(this, 0);
  setIgnoreMouseEvents.call(this, true);
  setFocusable.call(this, false);
  this.setSkipTaskbar(true);
  showInactive.call(this);
}

proto.show = showUnseen;
proto.showInactive = showUnseen;
for (const name of ['focus', 'moveTop', 'restore', 'maximize', 'setOpacity', 'setIgnoreMouseEvents', 'setFocusable']) {
  proto[name] = function () {};
}
app.focus = () => {};

// Without this, Windows reports a window behind others as covered, and it stops being drawn.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

// Registered before the app's own start-up code, so it runs first.
app.once('ready', () => {
  globalShortcut.register = () => true;
  globalShortcut.registerAll = () => {};
});

global.os11Quiet = true;
