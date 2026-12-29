using System;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;

namespace InfinityLayersWidget
{
    public class SetupWindow : Window
    {
        private readonly WidgetSettings _settings;
        private readonly Action _settingsChangedCallback;
        private readonly Action<string> _snapCallback;

        private ComboBox _layoutCombo;
        private ComboBox _themeCombo;
        private ComboBox _placementCombo;
        private Slider _opacitySlider;
        private TextBlock _opacityValueText;
        private CheckBox _lockPosCheck;
        private CheckBox _autoHideFullCheck;
        private CheckBox _showInTaskbarCheck;
        private CheckBox _hotkeyCheck;
        private CheckBox _startupCheck;
        private CheckBox _notifyCompleteCheck;
        private CheckBox _notifySwapCheck;
        private TextBox _webUrlBox;

        public SetupWindow(WidgetSettings settings, Action settingsChangedCallback, Action<string> snapCallback)
        {
            _settings = settings;
            _settingsChangedCallback = settingsChangedCallback;
            _snapCallback = snapCallback;

            Title = "Infinity Layers Widget — Settings";
            Icon = IconFactory.GetAppWindowIcon();
            Width = 480;
            Height = 610;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            Background = new SolidColorBrush(Color.FromRgb(15, 20, 30));
            Foreground = new SolidColorBrush(Color.FromRgb(241, 245, 249));
            FontFamily = new FontFamily("Segoe UI");
            ResizeMode = ResizeMode.NoResize;

            BuildUi();
        }

        private void BuildUi()
        {
            StackPanel root = new StackPanel { Margin = new Thickness(20) };

            root.Children.Add(new TextBlock
            {
                Text = "Widget Preferences",
                FontSize = 19,
                FontWeight = FontWeights.SemiBold,
                Foreground = Brushes.White
            });
            root.Children.Add(new TextBlock
            {
                Text = "Customize appearance, desktop pinning, and browser telemetry alerts.",
                FontSize = 12,
                Foreground = new SolidColorBrush(Color.FromRgb(148, 163, 184)),
                Margin = new Thickness(0, 3, 0, 14)
            });

            // Card 1: Theme & Layout
            Border appearanceCard = CreateSectionCard("Appearance");
            StackPanel appBody = (StackPanel)appearanceCard.Child;

            Grid comboRow = new Grid { Margin = new Thickness(0, 4, 0, 10) };
            comboRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            comboRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(12) });
            comboRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            _layoutCombo = new ComboBox { Height = 30 };
            _layoutCombo.Items.Add("Grid Rings");
            _layoutCombo.Items.Add("Compact List");
            _layoutCombo.Items.Add("Mini Pill");
            _layoutCombo.SelectedIndex = (int)_settings.Layout;
            _layoutCombo.SelectionChanged += delegate
            {
                _settings.Layout = (LayoutMode)_layoutCombo.SelectedIndex;
                ApplyAndSave();
            };

            StackPanel layoutWrap = new StackPanel();
            layoutWrap.Children.Add(CreateFieldLabel("Layout"));
            layoutWrap.Children.Add(_layoutCombo);
            Grid.SetColumn(layoutWrap, 0);
            comboRow.Children.Add(layoutWrap);

            _themeCombo = new ComboBox { Height = 30 };
            _themeCombo.Items.Add("Dark Glass");
            _themeCombo.Items.Add("AMOLED Black");
            _themeCombo.Items.Add("Light Frost");
            _themeCombo.Items.Add("Windows Accent");
            _themeCombo.SelectedIndex = (int)_settings.Theme;
            _themeCombo.SelectionChanged += delegate
            {
                _settings.Theme = (ThemeMode)_themeCombo.SelectedIndex;
                ApplyAndSave();
            };

            StackPanel themeWrap = new StackPanel();
            themeWrap.Children.Add(CreateFieldLabel("Theme"));
            themeWrap.Children.Add(_themeCombo);
            Grid.SetColumn(themeWrap, 2);
            comboRow.Children.Add(themeWrap);
            appBody.Children.Add(comboRow);

            Grid opRow = new Grid();
            opRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            opRow.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            opRow.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            TextBlock opLbl = new TextBlock { Text = "Opacity", FontSize = 12, VerticalAlignment = VerticalAlignment.Center, Foreground = new SolidColorBrush(Color.FromRgb(203, 213, 225)), Margin = new Thickness(0, 0, 10, 0) };
            _opacitySlider = new Slider { Minimum = 0.45, Maximum = 1.0, Value = _settings.Opacity, VerticalAlignment = VerticalAlignment.Center };
            _opacityValueText = new TextBlock { Text = Math.Round(_settings.Opacity * 100) + "%", FontSize = 12, Width = 40, TextAlignment = TextAlignment.Right, VerticalAlignment = VerticalAlignment.Center, Foreground = new SolidColorBrush(Color.FromRgb(148, 163, 184)) };
            _opacitySlider.ValueChanged += delegate
            {
                _opacityValueText.Text = Math.Round(_opacitySlider.Value * 100) + "%";
                _settings.Opacity = _opacitySlider.Value;
                ApplyAndSave();
            };

            Grid.SetColumn(opLbl, 0);
            Grid.SetColumn(_opacitySlider, 1);
            Grid.SetColumn(_opacityValueText, 2);
            opRow.Children.Add(opLbl);
            opRow.Children.Add(_opacitySlider);
            opRow.Children.Add(_opacityValueText);
            appBody.Children.Add(opRow);
            root.Children.Add(appearanceCard);

            // Card 2: Placement & Behavior
            Border behaviorCard = CreateSectionCard("Desktop & Behavior");
            StackPanel behBody = (StackPanel)behaviorCard.Child;

            _placementCombo = new ComboBox { Height = 30, Margin = new Thickness(0, 2, 0, 8) };
            _placementCombo.Items.Add("On Desktop (Behind Apps)");
            _placementCombo.Items.Add("Normal Window");
            _placementCombo.Items.Add("Always on Top");
            _placementCombo.SelectedIndex = (int)_settings.Placement;
            _placementCombo.SelectionChanged += delegate
            {
                _settings.Placement = (PlacementMode)_placementCombo.SelectedIndex;
                _settings.AlwaysOnTop = (_settings.Placement == PlacementMode.AlwaysOnTop);
                ApplyAndSave();
            };
            behBody.Children.Add(CreateFieldLabel("Window Placement"));
            behBody.Children.Add(_placementCombo);

            // Snap buttons
            StackPanel snapRow = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 2, 0, 10) };
            snapRow.Children.Add(new TextBlock { Text = "Snap Corner:", FontSize = 12, VerticalAlignment = VerticalAlignment.Center, Foreground = new SolidColorBrush(Color.FromRgb(148, 163, 184)), Margin = new Thickness(0, 0, 8, 0) });
            string[] corners = new[] { "TL", "TR", "BL", "BR", "C" };
            for (int i = 0; i < corners.Length; i++)
            {
                string code = corners[i];
                Button sb = new Button
                {
                    Content = code,
                    Width = 38,
                    Height = 24,
                    Margin = new Thickness(0, 0, 5, 0),
                    Background = new SolidColorBrush(Color.FromRgb(30, 41, 59)),
                    Foreground = Brushes.White,
                    BorderBrush = new SolidColorBrush(Color.FromRgb(51, 65, 85)),
                    FontSize = 11,
                    Cursor = Cursors.Hand
                };
                sb.Click += delegate { if (_snapCallback != null) _snapCallback(code); };
                snapRow.Children.Add(sb);
            }
            behBody.Children.Add(snapRow);

            _lockPosCheck = CreateToggle("Lock widget position", _settings.LockPosition, delegate { _settings.LockPosition = _lockPosCheck.IsChecked == true; ApplyAndSave(); });
            _autoHideFullCheck = CreateToggle("Auto-hide during full-screen apps/games", _settings.AutoHideFullscreen, delegate { _settings.AutoHideFullscreen = _autoHideFullCheck.IsChecked == true; ApplyAndSave(); });
            _showInTaskbarCheck = CreateToggle("Show in taskbar & Alt+Tab", _settings.ShowInTaskbar, delegate { _settings.ShowInTaskbar = _showInTaskbarCheck.IsChecked == true; ApplyAndSave(); });
            _hotkeyCheck = CreateToggle("Enable global toggle hotkey (Ctrl + Alt + P)", _settings.HotkeyEnabled, delegate { _settings.HotkeyEnabled = _hotkeyCheck.IsChecked == true; ApplyAndSave(); });
            _startupCheck = CreateToggle("Launch automatically with Windows", _settings.StartWithWindows, delegate
            {
                _settings.StartWithWindows = _startupCheck.IsChecked == true;
                SettingsStore.SetStartupEnabled(_settings.StartWithWindows);
                ApplyAndSave();
            });

            behBody.Children.Add(_lockPosCheck);
            behBody.Children.Add(_autoHideFullCheck);
            behBody.Children.Add(_showInTaskbarCheck);
            behBody.Children.Add(_hotkeyCheck);
            behBody.Children.Add(_startupCheck);
            root.Children.Add(behaviorCard);

            // Card 3: Alerts & Web URL
            Border alertCard = CreateSectionCard("Alerts & Connection");
            StackPanel alertBody = (StackPanel)alertCard.Child;
            _notifyCompleteCheck = CreateToggle("Desktop toast notification on Print Complete", _settings.NotifyPrintComplete, delegate { _settings.NotifyPrintComplete = _notifyCompleteCheck.IsChecked == true; ApplyAndSave(); });
            _notifySwapCheck = CreateToggle("Desktop toast notification on Filament Swap", _settings.NotifyFilamentSwap, delegate { _settings.NotifyFilamentSwap = _notifySwapCheck.IsChecked == true; ApplyAndSave(); });
            alertBody.Children.Add(_notifyCompleteCheck);
            alertBody.Children.Add(_notifySwapCheck);

            alertBody.Children.Add(CreateFieldLabel("Infinity Layers Web App URL"));
            _webUrlBox = new TextBox
            {
                Text = _settings.WebAppUrl,
                Height = 28,
                Padding = new Thickness(6, 3, 6, 3),
                Background = new SolidColorBrush(Color.FromRgb(26, 34, 49)),
                Foreground = Brushes.White,
                BorderBrush = new SolidColorBrush(Color.FromRgb(51, 65, 85))
            };
            _webUrlBox.LostFocus += delegate { _settings.WebAppUrl = _webUrlBox.Text.Trim(); ApplyAndSave(); };
            alertBody.Children.Add(_webUrlBox);
            root.Children.Add(alertCard);

            Button doneBtn = new Button
            {
                Content = "Done",
                Width = 100,
                Height = 32,
                HorizontalAlignment = HorizontalAlignment.Right,
                Margin = new Thickness(0, 8, 0, 0),
                Background = new SolidColorBrush(Color.FromRgb(16, 185, 129)),
                Foreground = new SolidColorBrush(Color.FromRgb(10, 22, 16)),
                FontWeight = FontWeights.Bold,
                BorderThickness = new Thickness(0),
                Cursor = Cursors.Hand
            };
            doneBtn.Click += delegate { _settings.WebAppUrl = _webUrlBox.Text.Trim(); ApplyAndSave(); Close(); };
            root.Children.Add(doneBtn);

            Content = root;
        }

        private Border CreateSectionCard(string heading)
        {
            Border b = new Border
            {
                Background = new SolidColorBrush(Color.FromRgb(22, 29, 41)),
                BorderBrush = new SolidColorBrush(Color.FromArgb(40, 255, 255, 255)),
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(10),
                Padding = new Thickness(14, 10, 14, 12),
                Margin = new Thickness(0, 0, 0, 10)
            };
            StackPanel sp = new StackPanel();
            sp.Children.Add(new TextBlock
            {
                Text = heading,
                FontSize = 12.5,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(Color.FromRgb(61, 224, 122)),
                Margin = new Thickness(0, 0, 0, 6)
            });
            b.Child = sp;
            return b;
        }

        private TextBlock CreateFieldLabel(string text)
        {
            return new TextBlock
            {
                Text = text,
                FontSize = 11.5,
                Foreground = new SolidColorBrush(Color.FromRgb(148, 163, 184)),
                Margin = new Thickness(0, 2, 0, 3)
            };
        }

        private CheckBox CreateToggle(string text, bool isChecked, RoutedEventHandler onChanged)
        {
            CheckBox cb = new CheckBox
            {
                Content = text,
                IsChecked = isChecked,
                Foreground = new SolidColorBrush(Color.FromRgb(226, 232, 240)),
                FontSize = 12,
                Margin = new Thickness(0, 3, 0, 3)
            };
            cb.Checked += onChanged;
            cb.Unchecked += onChanged;
            return cb;
        }

        private void ApplyAndSave()
        {
            SettingsStore.Save(_settings);
            if (_settingsChangedCallback != null) _settingsChangedCallback();
        }
    }
}
