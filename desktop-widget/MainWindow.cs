using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Shapes;
using System.Windows.Threading;
using Forms = System.Windows.Forms;

namespace InfinityLayersWidget
{
    public class MainWindow : Window
    {
        [DllImport("dwmapi.dll", PreserveSig = true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool UnregisterHotKey(IntPtr hWnd, int id);

        [DllImport("user32.dll")]
        private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")]
        private static extern bool IsZoomed(IntPtr hWnd);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int GetClassName(IntPtr hWnd, System.Text.StringBuilder lpClassName, int nMaxCount);
        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);
        [DllImport("user32.dll")]
        private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

        [StructLayout(LayoutKind.Sequential)]
        private struct RECT { public int Left, Top, Right, Bottom; }

        [StructLayout(LayoutKind.Sequential)]
        private struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }

        [StructLayout(LayoutKind.Sequential)]
        private struct WINDOWPOS { public IntPtr hwnd; public IntPtr hwndInsertAfter; public int x; public int y; public int cx; public int cy; public uint flags; }

        private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        private static readonly IntPtr HWND_NOTOPMOST = new IntPtr(-2);
        private static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
        private const uint SWP_NOSIZE = 0x0001;
        private const uint SWP_NOMOVE = 0x0002;
        private const uint SWP_NOZORDER = 0x0004;
        private const uint SWP_NOACTIVATE = 0x0010;
        private const uint SWP_SHOWWINDOW = 0x0040;
        private const int WM_WINDOWPOSCHANGING = 0x0046;
        private const int GWL_EXSTYLE = -20;
        private const int WS_EX_LAYERED = 0x00080000;
        private const int WS_EX_TRANSPARENT = 0x00000020;

        private const int WM_HOTKEY = 0x0312;
        private const int HOTKEY_ID = 9002;
        private const uint MOD_ALT = 0x0001;
        private const uint MOD_CONTROL = 0x0002;
        private const uint VK_P = 0x50;

        private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        private const int DWMWCP_ROUND = 2;
        private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;

        private WidgetSettings _settings;
        private ThemePalette _palette;
        private TelemetryServer _telemetryServer;
        private CrealityBridgeManager _bridgeManager;
        private PrinterTelemetry _telemetry = new PrinterTelemetry();

        private DispatcherTimer _uiTimer;
        private DispatcherTimer _fullscreenTimer;
        private Forms.NotifyIcon _trayIcon;
        private Forms.ToolStripMenuItem _visibilityMenuItem;
        private Forms.ToolStripMenuItem _pauseMenuItem;
        private Forms.ToolStripMenuItem _bridgeStatusItem;
        private Forms.ToolStripMenuItem _bridgeToggleItem;
        private Forms.ToolStripMenuItem _bridgeAutoStartItem;
        private Forms.ToolStripMenuItem _alwaysOnTopMenuItem;
        private Forms.ToolStripMenuItem _desktopModeMenuItem;
        private Forms.ToolStripMenuItem _normalModeMenuItem;
        private Forms.ToolStripMenuItem _lockPosMenuItem;
        private Forms.ToolStripMenuItem _clickThroughMenuItem;

        private bool _isExiting;
        private bool _hiddenForFullscreen;
        private bool _userHidden;
        private bool _hotkeyRegistered;
        private bool _wasPrinting;
        private bool _wasSwapPause;

        private SetupWindow _setupWindow;
        private DetailPopupWindow _detailWindow;
        private HwndSource _hwndSource;

        private Border _cardBorder;
        private Border _statusPillBorder;
        private TextBlock _statusPillText;
        private Grid _headerGrid;
        private TextBlock _titleText;
        private Panel _cardsContainer;
        private TextBlock _footerText;
        private StackPanel _actionButtons;
        private Path _pinPath;
        private List<Path> _headerIconPaths = new List<Path>();

        public MainWindow()
        {
            _settings = SettingsStore.Load();
            _palette = ThemePalette.Resolve(_settings.Theme);

            Title = "Infinity Layers Widget";
            Icon = IconFactory.GetAppWindowIcon();
            AllowsTransparency = false;
            WindowStyle = WindowStyle.None;
            Background = new SolidColorBrush(_palette.WindowBg);
            ResizeMode = ResizeMode.NoResize;
            SizeToContent = SizeToContent.WidthAndHeight;
            ShowInTaskbar = _settings.ShowInTaskbar;
            Topmost = _settings.AlwaysOnTop;
            Opacity = _settings.Opacity;
            FontFamily = new FontFamily("Segoe UI");

            BuildUi();
            InitTrayIcon();
            RestorePosition();

            _telemetryServer = new TelemetryServer(_settings.TelemetryPort, OnTelemetryReceived);
            _bridgeManager = new CrealityBridgeManager(_settings.CrealityDashboardUrl);

            SourceInitialized += delegate
            {
                try
                {
                    IntPtr hwnd = new WindowInteropHelper(this).Handle;
                    ApplyDwmAttributes(hwnd);
                    ApplyClickThroughFlag(_settings.ClickThrough);
                    _hwndSource = HwndSource.FromHwnd(hwnd);
                    if (_hwndSource != null) _hwndSource.AddHook(WndProc);
                    UpdateHotkeyRegistration();
                }
                catch { }
            };

            Loaded += delegate
            {
                RestorePosition();
                ApplyPlacement(_settings.Placement);
                SettingsStore.Save(_settings);
                _telemetryServer.Start();
                if (_settings.AutoStartCrealityBridge && _bridgeManager.Exists)
                {
                    System.Threading.ThreadPool.QueueUserWorkItem(delegate
                    {
                        string startMsg;
                        bool started = _bridgeManager.Start(out startMsg);
                        Dispatcher.BeginInvoke(new Action(delegate
                        {
                            UpdateBridgeMenuState();
                            if (!started && _trayIcon != null)
                            {
                                _trayIcon.ShowBalloonTip(4000, "Creality Print Bridge", startMsg, Forms.ToolTipIcon.Warning);
                            }
                        }));
                    });
                }
                RenderMetrics();
                StartTimers();
            };

            LocationChanged += delegate
            {
                if (IsLoaded && WindowState == WindowState.Normal)
                {
                    _settings.WindowLeft = Left;
                    _settings.WindowTop = Top;
                    _settings.HasSavedPosition = true;
                }
            };

            Closing += delegate(object s, System.ComponentModel.CancelEventArgs e)
            {
                if (!_isExiting)
                {
                    e.Cancel = true;
                    _userHidden = true;
                    Hide();
                    UpdateTrayMenuLabels();
                    return;
                }
                UnregisterGlobalHotkey();
                _telemetryServer.Stop();
                if (_bridgeManager != null) _bridgeManager.Stop(true);
                SettingsStore.Save(_settings);
                if (_trayIcon != null)
                {
                    _trayIcon.Visible = false;
                    _trayIcon.Dispose();
                }
            };
        }

        private void OnTelemetryReceived(PrinterTelemetry incoming)
        {
            Dispatcher.BeginInvoke(new Action(delegate
            {
                bool prevPrinting = _wasPrinting;
                bool prevSwap = _wasSwapPause;
                _telemetry = incoming;

                if (prevPrinting && !incoming.isPrinting && !incoming.isPaused && !incoming.isFilamentChangePause && incoming.printProgress == 0)
                {
                    if (_settings.NotifyPrintComplete && _trayIcon != null)
                    {
                        _trayIcon.ShowBalloonTip(4500, "Print Complete", "Your 3D print job has finished!", Forms.ToolTipIcon.Info);
                    }
                }
                if (!prevSwap && incoming.isFilamentChangePause)
                {
                    if (_settings.NotifyFilamentSwap && _trayIcon != null)
                    {
                        _trayIcon.ShowBalloonTip(5000, "Filament Change Required", "Print paused for spool swap at Z=" + incoming.currentZ.ToString("F2") + "mm.", Forms.ToolTipIcon.Warning);
                    }
                }

                _wasPrinting = incoming.isPrinting;
                _wasSwapPause = incoming.isFilamentChangePause;

                RenderMetrics();
                UpdateTrayIcon();
                UpdateTrayMenuLabels();
                if (_detailWindow != null && _detailWindow.IsVisible)
                {
                    _detailWindow.UpdateData();
                }
            }));
        }

        private void StartTimers()
        {
            _uiTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3) };
            _uiTimer.Tick += delegate
            {
                RenderMetrics();
                UpdateTrayIcon();
            };
            _uiTimer.Start();

            _fullscreenTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2) };
            _fullscreenTimer.Tick += delegate { CheckFullscreenAutoHide(); };
            _fullscreenTimer.Start();
        }

        private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
        {
            if (msg == WM_HOTKEY && wParam.ToInt32() == HOTKEY_ID)
            {
                ToggleVisibility();
                handled = true;
            }
            else if (msg == WM_WINDOWPOSCHANGING && _settings.Placement == PlacementMode.Desktop && lParam != IntPtr.Zero)
            {
                WINDOWPOS wp = (WINDOWPOS)Marshal.PtrToStructure(lParam, typeof(WINDOWPOS));
                wp.hwndInsertAfter = HWND_BOTTOM;
                wp.flags &= ~SWP_NOZORDER;
                Marshal.StructureToPtr(wp, lParam, true);
            }
            return IntPtr.Zero;
        }

        private void UpdateHotkeyRegistration()
        {
            IntPtr hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            if (_settings.HotkeyEnabled)
            {
                if (!_hotkeyRegistered)
                    _hotkeyRegistered = RegisterHotKey(hwnd, HOTKEY_ID, MOD_CONTROL | MOD_ALT, VK_P);
            }
            else
            {
                UnregisterGlobalHotkey();
            }
        }

        private void UnregisterGlobalHotkey()
        {
            if (!_hotkeyRegistered) return;
            try
            {
                IntPtr hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd != IntPtr.Zero) UnregisterHotKey(hwnd, HOTKEY_ID);
            }
            catch { }
            _hotkeyRegistered = false;
        }

        private void ApplyDwmAttributes(IntPtr hwnd)
        {
            int dark = _palette.IsLight ? 0 : 1;
            DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref dark, sizeof(int));
            int round = DWMWCP_ROUND;
            DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref round, sizeof(int));
        }

        private void ApplyClickThroughFlag(bool enable)
        {
            try
            {
                IntPtr hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd == IntPtr.Zero) return;
                int exStyle = GetWindowLong(hwnd, GWL_EXSTYLE);
                SetWindowLong(hwnd, GWL_EXSTYLE, enable ? (exStyle | WS_EX_LAYERED | WS_EX_TRANSPARENT) : (exStyle & ~WS_EX_TRANSPARENT));
            }
            catch { }
        }

        private void ApplyThemeAndSettings()
        {
            _palette = ThemePalette.Resolve(_settings.Theme);
            Background = new SolidColorBrush(_palette.WindowBg);
            _cardBorder.Background = BuildCardBackgroundBrush();
            _cardBorder.BorderBrush = new SolidColorBrush(_palette.CardBorder);
            _titleText.Foreground = new SolidColorBrush(_palette.PrimaryText);
            _footerText.Foreground = new SolidColorBrush(_palette.MutedText);
            ShowInTaskbar = _settings.ShowInTaskbar;
            Opacity = _settings.Opacity;

            for (int i = 0; i < _headerIconPaths.Count; i++)
                _headerIconPaths[i].Stroke = new SolidColorBrush(_palette.SecondaryText);

            ApplyPlacement(_settings.Placement);
            UpdatePinAppearance();
            UpdateHotkeyRegistration();
            UpdateTrayMenuLabels();

            IntPtr hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd != IntPtr.Zero)
            {
                try { ApplyDwmAttributes(hwnd); } catch { }
            }
            RenderMetrics();
        }

        private Brush BuildCardBackgroundBrush()
        {
            if (_settings.Theme == ThemeMode.AmoledBlack)
                return new SolidColorBrush(Color.FromRgb(0, 0, 0));
            if (_settings.Theme == ThemeMode.LightFrost)
                return new LinearGradientBrush(Color.FromRgb(246, 249, 253), Color.FromRgb(230, 237, 246), new Point(0, 0), new Point(1, 1));
            if (_settings.Theme == ThemeMode.AccentSync)
                return new LinearGradientBrush(Color.FromRgb(20, 26, 36), Color.FromRgb(12, 17, 26), new Point(0, 0), new Point(1, 1));

            LinearGradientBrush grad = new LinearGradientBrush { StartPoint = new Point(0, 0), EndPoint = new Point(1, 1) };
            grad.GradientStops.Add(new GradientStop(Color.FromRgb(30, 36, 44), 0.0));
            grad.GradientStops.Add(new GradientStop(Color.FromRgb(24, 30, 37), 0.45));
            grad.GradientStops.Add(new GradientStop(Color.FromRgb(31, 41, 52), 1.0));
            return grad;
        }

        private Brush BuildTileBackgroundBrush()
        {
            if (_settings.Theme == ThemeMode.LightFrost)
                return new LinearGradientBrush(Color.FromArgb(190, 255, 255, 255), Color.FromArgb(150, 238, 243, 250), new Point(0, 0), new Point(0, 1));
            if (_settings.Theme == ThemeMode.AmoledBlack)
                return new LinearGradientBrush(Color.FromRgb(20, 20, 22), Color.FromRgb(12, 12, 14), new Point(0, 0), new Point(0, 1));

            LinearGradientBrush grad = new LinearGradientBrush { StartPoint = new Point(0, 0), EndPoint = new Point(0, 1) };
            grad.GradientStops.Add(new GradientStop(Color.FromArgb(145, 58, 66, 76), 0.0));
            grad.GradientStops.Add(new GradientStop(Color.FromArgb(135, 39, 46, 54), 1.0));
            return grad;
        }

        private void BuildUi()
        {
            Grid outer = new Grid();
            _cardBorder = new Border
            {
                Background = BuildCardBackgroundBrush(),
                BorderBrush = new SolidColorBrush(_palette.CardBorder),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(22, 18, 22, 16),
                MinWidth = 240,
                MaxWidth = 760
            };

            _cardBorder.MouseLeftButtonDown += delegate(object s, MouseButtonEventArgs e)
            {
                if (_settings.LockPosition) return;
                if (e.ButtonState == MouseButtonState.Pressed)
                {
                    try { DragMove(); SettingsStore.Save(_settings); } catch { }
                }
            };
            _cardBorder.MouseEnter += delegate { _actionButtons.Opacity = 1.0; };
            _cardBorder.MouseLeave += delegate { _actionButtons.Opacity = 0.8; };

            StackPanel mainStack = new StackPanel();

            _headerGrid = new Grid { Margin = new Thickness(2, 0, 2, 16) };
            _headerGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            _headerGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            StackPanel titleRow = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            _titleText = new TextBlock
            {
                Text = "Infinity Layers",
                FontSize = 19,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(_palette.PrimaryText),
                VerticalAlignment = VerticalAlignment.Center
            };
            titleRow.Children.Add(_titleText);

            _statusPillBorder = new Border
            {
                CornerRadius = new CornerRadius(11),
                Background = new SolidColorBrush(_palette.Accent),
                Padding = new Thickness(10, 2, 10, 2),
                Margin = new Thickness(10, 1, 0, 0),
                VerticalAlignment = VerticalAlignment.Center
            };
            _statusPillText = new TextBlock
            {
                Text = "Idle",
                FontSize = 12,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(_palette.IsLight ? Colors.White : Color.FromRgb(10, 22, 16))
            };
            _statusPillBorder.Child = _statusPillText;
            titleRow.Children.Add(_statusPillBorder);
            Grid.SetColumn(titleRow, 0);
            _headerGrid.Children.Add(titleRow);

            _actionButtons = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center, Opacity = 0.8 };
            _actionButtons.Children.Add(CreateHeaderIconButton(IconFactory.GetWebAppGeometry(), "Open Infinity Layers Web Streamer", delegate
            {
                try { Process.Start(_settings.WebAppUrl); } catch { }
            }));
            _actionButtons.Children.Add(CreateHeaderIconButton(IconFactory.GetBeepGeometry(), "Beep Printer Buzzer", delegate
            {
                _telemetryServer.EnqueueCommand("beep");
            }));

            Button pinBtn = CreateHeaderIconButton(IconFactory.GetPinGeometry(), "Switch placement (On Desktop / Always on Top)", delegate
            {
                PlacementMode next = _settings.Placement == PlacementMode.AlwaysOnTop ? PlacementMode.Desktop : PlacementMode.AlwaysOnTop;
                SetPlacementMode(next);
            });
            _pinPath = (Path)pinBtn.Content;
            UpdatePinAppearance();
            _actionButtons.Children.Add(pinBtn);

            _actionButtons.Children.Add(CreateHeaderIconButton(IconFactory.GetSettingsGeometry(), "Widget Settings (Ctrl+Alt+P toggles widget)", delegate
            {
                OpenSetupWindow();
            }));
            _actionButtons.Children.Add(CreateHeaderIconButton(IconFactory.GetCloseGeometry(), "Hide to system tray", delegate
            {
                _userHidden = true;
                Hide();
                UpdateTrayMenuLabels();
            }));

            Grid.SetColumn(_actionButtons, 1);
            _headerGrid.Children.Add(_actionButtons);
            mainStack.Children.Add(_headerGrid);

            _cardsContainer = new WrapPanel { Orientation = Orientation.Horizontal };
            mainStack.Children.Add(_cardsContainer);

            _footerText = new TextBlock
            {
                Text = "Waiting for Infinity Layers browser app...",
                FontSize = 11.5,
                Foreground = new SolidColorBrush(_palette.MutedText),
                HorizontalAlignment = HorizontalAlignment.Right,
                Margin = new Thickness(2, 12, 4, 0)
            };
            mainStack.Children.Add(_footerText);

            _cardBorder.Child = mainStack;
            outer.Children.Add(_cardBorder);
            Content = outer;
        }

        private Button CreateHeaderIconButton(Geometry geo, string tooltip, RoutedEventHandler onClick)
        {
            Path icon = new Path
            {
                Data = geo,
                Stroke = new SolidColorBrush(_palette.SecondaryText),
                StrokeThickness = 1.65,
                StrokeStartLineCap = PenLineCap.Round,
                StrokeEndLineCap = PenLineCap.Round,
                StrokeLineJoin = PenLineJoin.Round,
                Width = 16,
                Height = 16,
                Stretch = Stretch.Uniform
            };
            _headerIconPaths.Add(icon);

            Button btn = new Button
            {
                Content = icon,
                Width = 30,
                Height = 30,
                Margin = new Thickness(5, 0, 0, 0),
                Background = Brushes.Transparent,
                BorderThickness = new Thickness(0),
                Cursor = Cursors.Hand,
                ToolTip = tooltip
            };

            ControlTemplate tpl = new ControlTemplate(typeof(Button));
            FrameworkElementFactory border = new FrameworkElementFactory(typeof(Border));
            border.SetValue(Border.BackgroundProperty, Brushes.Transparent);
            border.SetValue(Border.CornerRadiusProperty, new CornerRadius(5));
            border.Name = "bd";
            FrameworkElementFactory cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(VerticalAlignmentProperty, VerticalAlignment.Center);
            border.AppendChild(cp);
            tpl.VisualTree = border;

            Trigger hover = new Trigger { Property = UIElement.IsMouseOverProperty, Value = true };
            hover.Setters.Add(new Setter(Border.BackgroundProperty, new SolidColorBrush(Color.FromArgb(40, 148, 163, 184)), "bd"));
            tpl.Triggers.Add(hover);

            btn.Template = tpl;
            btn.Click += onClick;
            return btn;
        }

        private void RenderMetrics()
        {
            PrinterTelemetry t = _telemetry ?? new PrinterTelemetry();
            bool fresh = t.IsFresh(15);
            bool online = fresh && t.isConnected;

            _titleText.Text = (online && !string.IsNullOrWhiteSpace(t.printerName)) ? ShortenName(t.printerName, 18) : "Infinity Layers";

            string pillLabel = "Offline";
            Color pillColor = Color.FromRgb(100, 116, 139);
            if (online)
            {
                if (t.isFilamentChangePause) { pillLabel = "Swap"; pillColor = Color.FromRgb(245, 158, 11); }
                else if (t.isPrinting) { pillLabel = "Printing"; pillColor = _palette.Accent; }
                else if (t.isPaused) { pillLabel = "Paused"; pillColor = Color.FromRgb(251, 186, 56); }
                else if (t.isWaitingForClear) { pillLabel = "Clear Bed"; pillColor = Color.FromRgb(248, 113, 113); }
                else { pillLabel = "Ready"; pillColor = Color.FromRgb(56, 189, 248); }
            }
            else if (fresh)
            {
                pillLabel = "Standby";
                pillColor = Color.FromRgb(100, 116, 139);
            }
            _statusPillText.Text = pillLabel;
            _statusPillBorder.Background = new SolidColorBrush(pillColor);

            List<EssentialCardData> cards = BuildEssentialCards(t, fresh, online);

            bool isPill = _settings.Layout == LayoutMode.Pill;
            bool isCompact = _settings.Layout == LayoutMode.Compact;
            _headerGrid.Visibility = isPill ? Visibility.Collapsed : Visibility.Visible;
            _footerText.Visibility = isPill ? Visibility.Collapsed : Visibility.Visible;
            _cardBorder.Padding = isPill ? new Thickness(10, 7, 10, 7) : new Thickness(22, 18, 22, 16);

            StackPanel parent = (StackPanel)_cardBorder.Child;
            int idx = parent.Children.IndexOf(_cardsContainer);
            if (isCompact)
            {
                if (!(_cardsContainer is StackPanel))
                {
                    _cardsContainer = new StackPanel { Orientation = Orientation.Vertical };
                    parent.Children.RemoveAt(idx);
                    parent.Children.Insert(idx, _cardsContainer);
                }
            }
            else
            {
                if (!(_cardsContainer is WrapPanel))
                {
                    _cardsContainer = new WrapPanel { Orientation = Orientation.Horizontal };
                    parent.Children.RemoveAt(idx);
                    parent.Children.Insert(idx, _cardsContainer);
                }
            }

            _cardsContainer.Children.Clear();
            for (int i = 0; i < cards.Count; i++)
            {
                EssentialCardData c = cards[i];
                Border item = isPill ? CreatePillItem(c) : (isCompact ? CreateCompactRow(c) : CreateRingTile(c));
                item.Cursor = Cursors.Hand;
                item.MouseLeftButtonUp += delegate { OpenDetailPopup(); };
                _cardsContainer.Children.Add(item);
            }

            if (!fresh)
            {
                _footerText.Text = "Waiting for browser app · Port " + _settings.TelemetryPort;
            }
            else if (!online)
            {
                _footerText.Text = string.Format("Browser linked · Printer disconnected · {0:HH:mm}", DateTime.Now);
            }
            else if (t.isPrinting || t.isPaused || t.printProgress > 0)
            {
                string eta = string.IsNullOrEmpty(t.liveEta) ? "Calc..." : t.liveEta;
                string elapsed = string.IsNullOrEmpty(t.elapsedTime) ? "--" : t.elapsedTime;
                _footerText.Text = string.Format("Z {0:F2}mm · ETA {1} · Elapsed {2}", t.currentZ, eta, elapsed);
            }
            else
            {
                _footerText.Text = string.Format("Connected · Ready to print · {0:HH:mm}", DateTime.Now);
            }
        }

        private List<EssentialCardData> BuildEssentialCards(PrinterTelemetry t, bool fresh, bool online)
        {
            List<EssentialCardData> list = new List<EssentialCardData>();

            // 1. Print Progress
            int? progPct = null;
            string progDisplay = "Idle";
            string progSub = "No active job";
            Color progColor = _palette.Accent;
            if (!online)
            {
                progDisplay = fresh ? "Standby" : "Offline";
                progSub = fresh ? "Connect printer" : "Open web app";
            }
            else if (t.isPrinting || t.isPaused || t.isFilamentChangePause || t.printProgress > 0)
            {
                int rounded = (int)Math.Round(Math.Max(0, Math.Min(100, t.printProgress)));
                progPct = rounded;
                progDisplay = rounded + "%";
                progSub = !string.IsNullOrWhiteSpace(t.fileName) ? ShortenName(t.fileName, 18) : "Streaming G-code";
                if (t.isFilamentChangePause || t.isPaused) progColor = Color.FromRgb(251, 186, 56);
            }
            else
            {
                progPct = 100;
                progDisplay = "Ready";
                progSub = "Click for details";
                progColor = Color.FromRgb(56, 189, 248);
            }
            list.Add(new EssentialCardData
            {
                Kind = CardKind.PrintProgress,
                Title = "Print Job",
                SubLabel = progSub,
                DisplayValue = progDisplay,
                RingPercent = progPct,
                IsActive = online && t.isPrinting,
                IsConnected = online,
                AccentColorSafe = progColor,
                Tooltip = string.Format("Print Progress: {0}\nFile: {1}\nClick for details & controls", progDisplay, progSub)
            });

            // 2. Hotend Temp
            double hScale = t.hotendTarget > 0 ? t.hotendTarget : 220.0;
            int? hPct = online ? (int?)Math.Min(100, Math.Max(0, (int)Math.Round((t.hotendTemp / hScale) * 100.0))) : null;
            Color hColor = GetThermalColor(t.hotendTemp, t.hotendTarget, online, Color.FromRgb(248, 113, 113));
            list.Add(new EssentialCardData
            {
                Kind = CardKind.HotendTemp,
                Title = "Hotend",
                SubLabel = online ? (t.hotendTarget > 0 ? string.Format("Hotend · /{0:F0}°C", t.hotendTarget) : "Hotend · Idle") : "Hotend · --",
                DisplayValue = online ? string.Format("{0:F0}°C", t.hotendTemp) : "--°C",
                RingPercent = hPct,
                IsActive = online && t.hotendTarget > 0,
                IsConnected = online,
                AccentColorSafe = hColor,
                Tooltip = string.Format("Hotend: {0:F1}°C / {1:F0}°C", t.hotendTemp, t.hotendTarget)
            });

            // 3. Heated Bed Temp
            double bScale = t.bedTarget > 0 ? t.bedTarget : 80.0;
            int? bPct = online ? (int?)Math.Min(100, Math.Max(0, (int)Math.Round((t.bedTemp / bScale) * 100.0))) : null;
            Color bColor = GetThermalColor(t.bedTemp, t.bedTarget, online, Color.FromRgb(56, 189, 248));
            list.Add(new EssentialCardData
            {
                Kind = CardKind.BedTemp,
                Title = "Heated Bed",
                SubLabel = online ? (t.bedTarget > 0 ? string.Format("Bed · /{0:F0}°C", t.bedTarget) : "Bed · Idle") : "Bed · --",
                DisplayValue = online ? string.Format("{0:F0}°C", t.bedTemp) : "--°C",
                RingPercent = bPct,
                IsActive = online && t.bedTarget > 0,
                IsConnected = online,
                AccentColorSafe = bColor,
                Tooltip = string.Format("Bed: {0:F1}°C / {1:F0}°C", t.bedTemp, t.bedTarget)
            });

            return list;
        }

        private Color GetThermalColor(double temp, double target, bool online, Color hotColor)
        {
            if (!online) return Color.FromRgb(100, 116, 139);
            if (target > 0)
            {
                if (Math.Abs(temp - target) <= 3.0) return Color.FromRgb(61, 224, 122); // at target
                return Color.FromRgb(251, 186, 56); // heating/cooling
            }
            if (temp >= 50) return hotColor; // still hot while idle
            return Color.FromRgb(96, 165, 250); // cool idle
        }

        private Border CreatePillItem(EssentialCardData card)
        {
            Border pill = new Border
            {
                CornerRadius = new CornerRadius(12),
                Background = new SolidColorBrush(_palette.TileBg),
                BorderBrush = new SolidColorBrush(_palette.TileBorder),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(8, 4, 9, 4),
                Margin = new Thickness(3, 0, 3, 0),
                ToolTip = card.Tooltip
            };
            StackPanel row = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Center };
            row.Children.Add(new Ellipse
            {
                Width = 8,
                Height = 8,
                Fill = new SolidColorBrush(card.IsConnected ? card.AccentColorSafe : Color.FromRgb(100, 116, 139)),
                Margin = new Thickness(0, 0, 5, 0)
            });
            row.Children.Add(new TextBlock
            {
                Text = card.DisplayValue,
                FontSize = 11.5,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(_palette.PrimaryText)
            });
            pill.Child = row;
            return pill;
        }

        private Border CreateRingTile(EssentialCardData card)
        {
            Border tile = new Border
            {
                Width = 148,
                CornerRadius = new CornerRadius(14),
                Background = BuildTileBackgroundBrush(),
                BorderBrush = new SolidColorBrush(_palette.TileBorder),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(12, 18, 12, 16),
                Margin = new Thickness(6),
                ToolTip = card.Tooltip
            };

            StackPanel stack = new StackPanel { HorizontalAlignment = HorizontalAlignment.Center };
            MetricRingControl ring = new MetricRingControl
            {
                Width = 82,
                Height = 82,
                StrokeThickness = 6.8,
                Percentage = card.RingPercent,
                IsActive = card.IsActive,
                IsConnected = card.IsConnected,
                Kind = card.Kind,
                TrackColor = _palette.TrackColor,
                IconColor = _palette.PrimaryText,
                AccentColor = card.AccentColorSafe,
                HorizontalAlignment = HorizontalAlignment.Center
            };
            stack.Children.Add(ring);

            stack.Children.Add(new TextBlock
            {
                Text = card.DisplayValue,
                FontSize = 21,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(card.IsConnected ? _palette.PrimaryText : Color.FromRgb(148, 163, 184)),
                HorizontalAlignment = HorizontalAlignment.Center,
                Margin = new Thickness(0, 12, 0, 2)
            });

            stack.Children.Add(new TextBlock
            {
                Text = card.SubLabel,
                FontSize = 12,
                Foreground = new SolidColorBrush(_palette.SecondaryText),
                TextTrimming = TextTrimming.CharacterEllipsis,
                MaxWidth = 128,
                HorizontalAlignment = HorizontalAlignment.Center
            });

            tile.Child = stack;
            return tile;
        }

        private Border CreateCompactRow(EssentialCardData card)
        {
            Border row = new Border
            {
                Width = 250,
                CornerRadius = new CornerRadius(11),
                Background = new SolidColorBrush(_palette.TileBg),
                BorderBrush = new SolidColorBrush(_palette.TileBorder),
                BorderThickness = new Thickness(1),
                Padding = new Thickness(10, 8, 10, 8),
                Margin = new Thickness(2, 3, 2, 3),
                ToolTip = card.Tooltip
            };

            Grid g = new Grid();
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            g.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            MetricRingControl miniRing = new MetricRingControl
            {
                Width = 30,
                Height = 30,
                StrokeThickness = 3.2,
                Percentage = card.RingPercent,
                IsActive = card.IsActive,
                IsConnected = card.IsConnected,
                Kind = card.Kind,
                TrackColor = _palette.TrackColor,
                IconColor = _palette.PrimaryText,
                AccentColor = card.AccentColorSafe,
                InnerFillColor = Color.FromArgb(_palette.IsLight ? (byte)20 : (byte)80, 15, 23, 42),
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 9, 0)
            };
            Grid.SetColumn(miniRing, 0);
            g.Children.Add(miniRing);

            StackPanel mid = new StackPanel { VerticalAlignment = VerticalAlignment.Center };
            mid.Children.Add(new TextBlock
            {
                Text = card.SubLabel,
                FontSize = 11.5,
                FontWeight = FontWeights.Medium,
                Foreground = new SolidColorBrush(card.IsConnected ? _palette.PrimaryText : _palette.MutedText),
                TextTrimming = TextTrimming.CharacterEllipsis
            });

            Border barTrack = new Border
            {
                Height = 4,
                CornerRadius = new CornerRadius(2),
                Background = new SolidColorBrush(_palette.TrackColor),
                Margin = new Thickness(0, 4, 8, 0),
                HorizontalAlignment = HorizontalAlignment.Stretch
            };
            if (card.RingPercent.HasValue && card.IsConnected)
            {
                Grid barFillWrap = new Grid();
                barFillWrap.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(Math.Max(2, card.RingPercent.Value), GridUnitType.Star) });
                barFillWrap.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(Math.Max(0, 100 - card.RingPercent.Value), GridUnitType.Star) });
                Border fill = new Border { CornerRadius = new CornerRadius(2), Background = new SolidColorBrush(card.AccentColorSafe) };
                Grid.SetColumn(fill, 0);
                barFillWrap.Children.Add(fill);
                barTrack.Child = barFillWrap;
            }
            mid.Children.Add(barTrack);
            Grid.SetColumn(mid, 1);
            g.Children.Add(mid);

            TextBlock valBlock = new TextBlock
            {
                Text = card.DisplayValue,
                FontSize = 12.5,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(card.IsConnected ? _palette.PrimaryText : _palette.MutedText),
                VerticalAlignment = VerticalAlignment.Center
            };
            Grid.SetColumn(valBlock, 2);
            g.Children.Add(valBlock);

            row.Child = g;
            return row;
        }

        private void InitTrayIcon()
        {
            _trayIcon = new Forms.NotifyIcon
            {
                Icon = IconFactory.CreateTrayIcon(null, false, false),
                Text = "Infinity Layers Widget",
                Visible = true
            };

            Forms.ContextMenuStrip menu = new Forms.ContextMenuStrip();
            _bridgeStatusItem = new Forms.ToolStripMenuItem("Creality Bridge: Checking...") { Enabled = false };
            _bridgeToggleItem = new Forms.ToolStripMenuItem("Start Creality Bridge", null, delegate
            {
                if (_bridgeManager == null) return;
                bool running = _bridgeManager.IsRunning();
                _bridgeToggleItem.Enabled = false;
                System.Threading.ThreadPool.QueueUserWorkItem(delegate
                {
                    string msg;
                    bool isError = false;
                    if (running)
                    {
                        _bridgeManager.Stop(false);
                        msg = "Creality Print Bridge stopped.";
                    }
                    else
                    {
                        isError = !_bridgeManager.Start(out msg);
                    }
                    Dispatcher.BeginInvoke(new Action(delegate
                    {
                        UpdateBridgeMenuState();
                        if (_trayIcon != null)
                        {
                            _trayIcon.ShowBalloonTip(3000, "Creality Print Bridge", msg, isError ? Forms.ToolTipIcon.Warning : Forms.ToolTipIcon.Info);
                        }
                    }));
                });
            });
            Forms.ToolStripMenuItem openCrealityItem = new Forms.ToolStripMenuItem("Open Creality Dashboard (:5174)", null, delegate
            {
                if (_bridgeManager == null) return;
                _bridgeManager.OpenDashboardAsync(delegate(bool ok, string msg)
                {
                    Dispatcher.BeginInvoke(new Action(delegate
                    {
                        UpdateBridgeMenuState();
                        if (!ok && _trayIcon != null)
                        {
                            _trayIcon.ShowBalloonTip(3500, "Creality Print Bridge", msg, Forms.ToolTipIcon.Warning);
                        }
                    }));
                });
            });
            _bridgeAutoStartItem = new Forms.ToolStripMenuItem("Auto-Start Bridge with Widget", null, delegate
            {
                _settings.AutoStartCrealityBridge = !_settings.AutoStartCrealityBridge;
                UpdateBridgeMenuState();
                SettingsStore.Save(_settings);
            });

            _visibilityMenuItem = new Forms.ToolStripMenuItem("Hide Widget (Ctrl+Alt+P)", null, delegate { ToggleVisibility(); });
            _pauseMenuItem = new Forms.ToolStripMenuItem("Pause / Resume Print", null, delegate
            {
                _telemetryServer.EnqueueCommand(_telemetry.isPrinting ? "pause" : "resume");
            });
            Forms.ToolStripMenuItem openWebItem = new Forms.ToolStripMenuItem("Open Infinity Layers Web App", null, delegate
            {
                try { Process.Start(_settings.WebAppUrl); } catch { }
            });
            Forms.ToolStripMenuItem setupItem = new Forms.ToolStripMenuItem("Widget Settings...", null, delegate { OpenSetupWindow(); });

            Forms.ToolStripMenuItem snapMenu = new Forms.ToolStripMenuItem("Snap Position");
            snapMenu.DropDownItems.Add("Top-Left", null, delegate { SnapToCorner("TL"); });
            snapMenu.DropDownItems.Add("Top-Right", null, delegate { SnapToCorner("TR"); });
            snapMenu.DropDownItems.Add("Bottom-Left", null, delegate { SnapToCorner("BL"); });
            snapMenu.DropDownItems.Add("Bottom-Right", null, delegate { SnapToCorner("BR"); });
            snapMenu.DropDownItems.Add("Center", null, delegate { SnapToCorner("C"); });

            Forms.ToolStripMenuItem placementMenu = new Forms.ToolStripMenuItem("Window Placement");
            _desktopModeMenuItem = new Forms.ToolStripMenuItem("On Desktop (Behind Apps)", null, delegate { SetPlacementMode(PlacementMode.Desktop); });
            _normalModeMenuItem = new Forms.ToolStripMenuItem("Normal Window", null, delegate { SetPlacementMode(PlacementMode.Normal); });
            _alwaysOnTopMenuItem = new Forms.ToolStripMenuItem("Always on Top", null, delegate { SetPlacementMode(PlacementMode.AlwaysOnTop); });
            placementMenu.DropDownItems.Add(_desktopModeMenuItem);
            placementMenu.DropDownItems.Add(_normalModeMenuItem);
            placementMenu.DropDownItems.Add(_alwaysOnTopMenuItem);

            _lockPosMenuItem = new Forms.ToolStripMenuItem("Lock Position", null, delegate
            {
                _settings.LockPosition = !_settings.LockPosition;
                UpdateTrayMenuLabels();
                SettingsStore.Save(_settings);
            });
            _clickThroughMenuItem = new Forms.ToolStripMenuItem("Click-Through Mode", null, delegate
            {
                _settings.ClickThrough = !_settings.ClickThrough;
                ApplyClickThroughFlag(_settings.ClickThrough);
                UpdateTrayMenuLabels();
                SettingsStore.Save(_settings);
            });

            Forms.ToolStripMenuItem exitItem = new Forms.ToolStripMenuItem("Exit", null, delegate { _isExiting = true; Close(); });

            menu.Items.Add(_bridgeStatusItem);
            menu.Items.Add(_bridgeToggleItem);
            menu.Items.Add(openCrealityItem);
            menu.Items.Add(_bridgeAutoStartItem);
            menu.Items.Add(new Forms.ToolStripSeparator());
            menu.Items.Add(_visibilityMenuItem);
            menu.Items.Add(_pauseMenuItem);
            menu.Items.Add(openWebItem);
            menu.Items.Add(setupItem);
            menu.Items.Add(snapMenu);
            menu.Items.Add(placementMenu);
            menu.Items.Add(new Forms.ToolStripSeparator());
            menu.Items.Add(_lockPosMenuItem);
            menu.Items.Add(_clickThroughMenuItem);
            menu.Items.Add(new Forms.ToolStripSeparator());
            menu.Items.Add(exitItem);

            menu.Opening += delegate { UpdateBridgeMenuState(); };
            _trayIcon.ContextMenuStrip = menu;
            _trayIcon.DoubleClick += delegate { ToggleVisibility(); };
            _trayIcon.MouseClick += delegate(object s, Forms.MouseEventArgs e)
            {
                if (e.Button == Forms.MouseButtons.Left) BringToFront();
            };
            UpdateTrayMenuLabels();
        }

        private void UpdateTrayIcon()
        {
            if (_trayIcon == null) return;
            bool fresh = _telemetry.IsFresh(15);
            bool online = fresh && _telemetry.isConnected;
            double? pct = online && (_telemetry.isPrinting || _telemetry.printProgress > 0) ? (double?)_telemetry.printProgress : null;
            System.Drawing.Icon newIcon = IconFactory.CreateTrayIcon(pct, online, _telemetry.isPaused || _telemetry.isFilamentChangePause);
            System.Drawing.Icon old = _trayIcon.Icon;
            _trayIcon.Icon = newIcon;
            if (old != null) old.Dispose();

            _trayIcon.Text = online
                ? string.Format("Infinity Layers: {0:F0}% | H:{1:F0}°C B:{2:F0}°C", _telemetry.printProgress, _telemetry.hotendTemp, _telemetry.bedTemp)
                : "Infinity Layers Widget (Waiting)";
        }

        private void UpdateTrayMenuLabels()
        {
            if (_visibilityMenuItem != null)
                _visibilityMenuItem.Text = IsVisible ? "Hide Widget (Ctrl+Alt+P)" : "Show Widget (Ctrl+Alt+P)";
            if (_pauseMenuItem != null)
            {
                _pauseMenuItem.Text = _telemetry.isPrinting ? "Pause Print" : "Resume Print";
                _pauseMenuItem.Enabled = _telemetry.IsFresh(15) && _telemetry.isConnected && (_telemetry.isPrinting || _telemetry.isPaused || _telemetry.printProgress > 0);
            }
            if (_desktopModeMenuItem != null) _desktopModeMenuItem.Checked = _settings.Placement == PlacementMode.Desktop;
            if (_normalModeMenuItem != null) _normalModeMenuItem.Checked = _settings.Placement == PlacementMode.Normal;
            if (_alwaysOnTopMenuItem != null) _alwaysOnTopMenuItem.Checked = _settings.Placement == PlacementMode.AlwaysOnTop;
            if (_lockPosMenuItem != null) _lockPosMenuItem.Checked = _settings.LockPosition;
            if (_clickThroughMenuItem != null) _clickThroughMenuItem.Checked = _settings.ClickThrough;
            UpdateBridgeMenuState();
        }

        private void UpdateBridgeMenuState()
        {
            if (_bridgeManager == null) return;
            bool running = _bridgeManager.IsRunning();
            if (_bridgeStatusItem != null)
            {
                _bridgeStatusItem.Text = !_bridgeManager.Exists
                    ? "Creality Bridge: Not found"
                    : (running ? "Creality Bridge: Running (:80/:9999/:7125)" : "Creality Bridge: Stopped");
            }
            if (_bridgeToggleItem != null)
            {
                _bridgeToggleItem.Text = running ? "Stop Creality Bridge" : "Start Creality Bridge";
                _bridgeToggleItem.Enabled = _bridgeManager.Exists;
            }
            if (_bridgeAutoStartItem != null)
            {
                _bridgeAutoStartItem.Checked = _settings.AutoStartCrealityBridge;
                _bridgeAutoStartItem.Enabled = _bridgeManager.Exists;
            }
        }

        public void SnapToCorner(string corner)
        {
            Rect wa = SystemParameters.WorkArea;
            double w = Math.Max(220, ActualWidth);
            double h = Math.Max(70, ActualHeight);
            double m = 18;
            switch (corner)
            {
                case "TL": Left = wa.Left + m; Top = wa.Top + m; break;
                case "TR": Left = wa.Right - w - m; Top = wa.Top + m; break;
                case "BL": Left = wa.Left + m; Top = wa.Bottom - h - m; break;
                case "BR": Left = wa.Right - w - m; Top = wa.Bottom - h - m; break;
                default: Left = wa.Left + (wa.Width - w) / 2.0; Top = wa.Top + (wa.Height - h) / 2.0; break;
            }
            _settings.WindowLeft = Left;
            _settings.WindowTop = Top;
            _settings.HasSavedPosition = true;
            SettingsStore.Save(_settings);
            BringToFront();
        }

        private void SetPlacementMode(PlacementMode mode)
        {
            _settings.Placement = mode;
            _settings.AlwaysOnTop = (mode == PlacementMode.AlwaysOnTop);
            ApplyPlacement(mode);
            UpdatePinAppearance();
            UpdateTrayMenuLabels();
            SettingsStore.Save(_settings);
        }

        private void ApplyPlacement(PlacementMode mode)
        {
            Topmost = (mode == PlacementMode.AlwaysOnTop);
            try
            {
                IntPtr hwnd = new WindowInteropHelper(this).Handle;
                if (hwnd != IntPtr.Zero)
                {
                    IntPtr target = mode == PlacementMode.AlwaysOnTop ? HWND_TOPMOST : (mode == PlacementMode.Desktop ? HWND_BOTTOM : HWND_NOTOPMOST);
                    SetWindowPos(hwnd, target, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
                }
            }
            catch { }
        }

        private void UpdatePinAppearance()
        {
            if (_pinPath == null) return;
            _pinPath.Stroke = _settings.Placement == PlacementMode.AlwaysOnTop
                ? new SolidColorBrush(_palette.Accent)
                : new SolidColorBrush(_palette.SecondaryText);
        }

        public void BringToFront()
        {
            _userHidden = false;
            _hiddenForFullscreen = false;
            if (!IsVisible) Show();
            WindowState = WindowState.Normal;
            RestorePosition();
            ApplyPlacement(_settings.Placement);
            if (_settings.Placement != PlacementMode.Desktop)
            {
                Activate();
                Focus();
            }
            UpdateTrayMenuLabels();
        }

        private void ToggleVisibility()
        {
            if (IsVisible) { _userHidden = true; Hide(); }
            else BringToFront();
            UpdateTrayMenuLabels();
        }

        private void RestorePosition()
        {
            Rect workArea = SystemParameters.WorkArea;
            if (_settings.HasSavedPosition && !double.IsNaN(_settings.WindowLeft) && !double.IsNaN(_settings.WindowTop))
            {
                Left = Math.Max(workArea.Left, Math.Min(workArea.Right - 140, _settings.WindowLeft));
                Top = Math.Max(workArea.Top, Math.Min(workArea.Bottom - 60, _settings.WindowTop));
            }
            else
            {
                Left = workArea.Right - 520;
                Top = workArea.Top + 36;
            }
        }

        private void OpenSetupWindow()
        {
            if (_setupWindow != null && _setupWindow.IsVisible)
            {
                _setupWindow.Activate();
                return;
            }
            _setupWindow = new SetupWindow(_settings, ApplyThemeAndSettings, SnapToCorner);
            _setupWindow.Closed += delegate { _setupWindow = null; };
            _setupWindow.Show();
        }

        private void OpenDetailPopup()
        {
            if (_detailWindow != null && _detailWindow.IsVisible)
            {
                _detailWindow.UpdateData();
                _detailWindow.Activate();
                return;
            }
            _detailWindow = new DetailPopupWindow(_telemetryServer, _settings, RenderMetrics);
            _detailWindow.Closed += delegate { _detailWindow = null; };
            _detailWindow.Show();
        }

        private void CheckFullscreenAutoHide()
        {
            if (!_settings.AutoHideFullscreen)
            {
                if (_hiddenForFullscreen && !_userHidden)
                {
                    _hiddenForFullscreen = false;
                    Show();
                    ApplyPlacement(_settings.Placement);
                }
                return;
            }
            if (_userHidden) return;
            bool isFull = IsForegroundFullscreen();
            if (isFull && IsVisible) { _hiddenForFullscreen = true; Hide(); }
            else if (!isFull && _hiddenForFullscreen) { _hiddenForFullscreen = false; Show(); ApplyPlacement(_settings.Placement); }
        }

        private bool IsForegroundFullscreen()
        {
            try
            {
                IntPtr fg = GetForegroundWindow();
                if (fg == IntPtr.Zero) return false;
                IntPtr self = new WindowInteropHelper(this).Handle;
                if (fg == self) return false;
                IntPtr monitor = MonitorFromWindow(fg, 2);
                if (monitor != MonitorFromWindow(self, 2)) return false;

                System.Text.StringBuilder cls = new System.Text.StringBuilder(64);
                GetClassName(fg, cls, cls.Capacity);
                string c = cls.ToString();
                if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd") return false;

                const int GWL_STYLE = -16, WS_CAPTION = 0x00C00000;
                if (IsZoomed(fg) && (GetWindowLong(fg, GWL_STYLE) & WS_CAPTION) == WS_CAPTION) return false;

                RECT winRect;
                if (!GetWindowRect(fg, out winRect)) return false;
                MONITORINFO mi = new MONITORINFO { cbSize = Marshal.SizeOf(typeof(MONITORINFO)) };
                if (!GetMonitorInfo(monitor, ref mi)) return false;
                return winRect.Left <= mi.rcMonitor.Left && winRect.Top <= mi.rcMonitor.Top &&
                       winRect.Right >= mi.rcMonitor.Right && winRect.Bottom >= mi.rcMonitor.Bottom;
            }
            catch { return false; }
        }

        private static string ShortenName(string name, int maxLen)
        {
            if (string.IsNullOrEmpty(name)) return "Device";
            if (name.Length <= maxLen) return name;
            return name.Substring(0, maxLen - 1).TrimEnd() + "…";
        }
    }
}
