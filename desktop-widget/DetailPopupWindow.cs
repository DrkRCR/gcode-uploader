using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;

namespace InfinityLayersWidget
{
    public class DetailPopupWindow : Window
    {
        private readonly TelemetryServer _telemetryServer;
        private readonly WidgetSettings _settings;
        private readonly Action _refreshUiCallback;

        private TextBlock _titleText;
        private TextBlock _subText;
        private Border _statusBadge;
        private TextBlock _statusBadgeText;
        private TextBlock _metricsText;
        private Canvas _chartCanvas;
        private Button _pauseResumeBtn;

        public DetailPopupWindow(TelemetryServer server, WidgetSettings settings, Action refreshUiCallback)
        {
            _telemetryServer = server;
            _settings = settings;
            _refreshUiCallback = refreshUiCallback;

            Title = "Infinity Layers — Print Details";
            Icon = IconFactory.GetAppWindowIcon();
            Width = 440;
            Height = 420;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            ResizeMode = ResizeMode.NoResize;
            Background = new SolidColorBrush(Color.FromRgb(18, 24, 32));
            Foreground = new SolidColorBrush(Color.FromRgb(245, 248, 252));
            FontFamily = new FontFamily("Segoe UI");

            BuildUi();
            UpdateData();
        }

        private void BuildUi()
        {
            StackPanel root = new StackPanel { Margin = new Thickness(18) };

            // Header
            Grid header = new Grid { Margin = new Thickness(0, 0, 0, 12) };
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            header.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            StackPanel titleStack = new StackPanel();
            _titleText = new TextBlock
            {
                Text = "3D Printer",
                FontSize = 18,
                FontWeight = FontWeights.SemiBold,
                Foreground = Brushes.White,
                TextTrimming = TextTrimming.CharacterEllipsis
            };
            _subText = new TextBlock
            {
                Text = "Waiting for web streamer...",
                FontSize = 12,
                Foreground = new SolidColorBrush(Color.FromRgb(148, 163, 184)),
                Margin = new Thickness(0, 2, 0, 0),
                TextTrimming = TextTrimming.CharacterEllipsis
            };
            titleStack.Children.Add(_titleText);
            titleStack.Children.Add(_subText);
            Grid.SetColumn(titleStack, 0);
            header.Children.Add(titleStack);

            _statusBadge = new Border
            {
                CornerRadius = new CornerRadius(10),
                Background = new SolidColorBrush(Color.FromRgb(61, 224, 122)),
                Padding = new Thickness(10, 3, 10, 3),
                VerticalAlignment = VerticalAlignment.Center
            };
            _statusBadgeText = new TextBlock
            {
                Text = "Idle",
                FontSize = 11.5,
                FontWeight = FontWeights.Bold,
                Foreground = new SolidColorBrush(Color.FromRgb(10, 22, 16))
            };
            _statusBadge.Child = _statusBadgeText;
            Grid.SetColumn(_statusBadge, 1);
            header.Children.Add(_statusBadge);
            root.Children.Add(header);

            // Metrics Card
            Border metricsCard = new Border
            {
                Background = new SolidColorBrush(Color.FromRgb(26, 33, 44)),
                BorderBrush = new SolidColorBrush(Color.FromArgb(45, 255, 255, 255)),
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(10),
                Padding = new Thickness(12, 10, 12, 10),
                Margin = new Thickness(0, 0, 0, 12)
            };
            _metricsText = new TextBlock
            {
                FontSize = 12.5,
                Foreground = new SolidColorBrush(Color.FromRgb(226, 232, 240)),
                TextWrapping = TextWrapping.Wrap,
                LineHeight = 20
            };
            metricsCard.Child = _metricsText;
            root.Children.Add(metricsCard);

            // Thermal Chart Card
            Border chartCard = new Border
            {
                Background = new SolidColorBrush(Color.FromRgb(22, 29, 39)),
                BorderBrush = new SolidColorBrush(Color.FromArgb(45, 255, 255, 255)),
                BorderThickness = new Thickness(1),
                CornerRadius = new CornerRadius(10),
                Padding = new Thickness(12, 10, 12, 10),
                Margin = new Thickness(0, 0, 0, 14)
            };
            StackPanel chartWrap = new StackPanel();
            Grid chartHeader = new Grid { Margin = new Thickness(0, 0, 0, 6) };
            chartHeader.Children.Add(new TextBlock
            {
                Text = "Live Thermal Trend",
                FontSize = 12,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(Color.FromRgb(180, 190, 205))
            });
            TextBlock legend = new TextBlock
            {
                Text = "● Hotend   ● Bed",
                FontSize = 11,
                HorizontalAlignment = HorizontalAlignment.Right,
                Foreground = new SolidColorBrush(Color.FromRgb(148, 163, 184))
            };
            chartHeader.Children.Add(legend);
            chartWrap.Children.Add(chartHeader);

            _chartCanvas = new Canvas { Height = 105, ClipToBounds = true };
            chartWrap.Children.Add(_chartCanvas);
            chartCard.Child = chartWrap;
            root.Children.Add(chartCard);

            // Quick Actions Row
            Grid actions = new Grid();
            actions.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            actions.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            actions.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            _pauseResumeBtn = CreateActionButton("Pause Print", Color.FromRgb(245, 158, 11), delegate
            {
                PrinterTelemetry t = _telemetryServer.GetLatest();
                _telemetryServer.EnqueueCommand(t.isPrinting ? "pause" : "resume");
                if (_refreshUiCallback != null) _refreshUiCallback();
            });
            Grid.SetColumn(_pauseResumeBtn, 0);
            actions.Children.Add(_pauseResumeBtn);

            Button beepBtn = CreateActionButton("Beep Buzzer", Color.FromRgb(71, 85, 105), delegate
            {
                _telemetryServer.EnqueueCommand("beep");
            });
            beepBtn.Margin = new Thickness(8, 0, 8, 0);
            Grid.SetColumn(beepBtn, 1);
            actions.Children.Add(beepBtn);

            Button openWebBtn = CreateActionButton("Open Streamer", Color.FromRgb(16, 185, 129), delegate
            {
                try { Process.Start(_settings.WebAppUrl); } catch { }
            });
            Grid.SetColumn(openWebBtn, 2);
            actions.Children.Add(openWebBtn);

            root.Children.Add(actions);
            Content = root;
        }

        private Button CreateActionButton(string label, Color bg, RoutedEventHandler onClick)
        {
            Button btn = new Button
            {
                Content = label,
                Height = 34,
                Foreground = Brushes.White,
                FontSize = 12,
                FontWeight = FontWeights.SemiBold,
                Background = new SolidColorBrush(bg),
                BorderThickness = new Thickness(0),
                Cursor = Cursors.Hand
            };
            ControlTemplate tpl = new ControlTemplate(typeof(Button));
            FrameworkElementFactory bd = new FrameworkElementFactory(typeof(Border));
            bd.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Button.BackgroundProperty));
            bd.SetValue(Border.CornerRadiusProperty, new CornerRadius(8));
            FrameworkElementFactory cp = new FrameworkElementFactory(typeof(ContentPresenter));
            cp.SetValue(HorizontalAlignmentProperty, HorizontalAlignment.Center);
            cp.SetValue(VerticalAlignmentProperty, VerticalAlignment.Center);
            bd.AppendChild(cp);
            tpl.VisualTree = bd;
            btn.Template = tpl;
            btn.Click += onClick;
            return btn;
        }

        public void UpdateData()
        {
            PrinterTelemetry t = _telemetryServer.GetLatest();
            bool fresh = t.IsFresh(15);

            _titleText.Text = string.IsNullOrWhiteSpace(t.printerName) ? "Infinity Layers" : t.printerName;
            _subText.Text = !fresh
                ? "Waiting for Infinity Layers browser app..."
                : (!string.IsNullOrWhiteSpace(t.fileName) ? t.fileName : (t.isConnected ? "Connected · Ready" : "Printer Disconnected"));

            string statusLabel = "Offline";
            Color badgeColor = Color.FromRgb(100, 116, 139);
            if (fresh && t.isConnected)
            {
                if (t.isFilamentChangePause) { statusLabel = "Swap Spool"; badgeColor = Color.FromRgb(245, 158, 11); }
                else if (t.isPrinting) { statusLabel = "Printing"; badgeColor = Color.FromRgb(61, 224, 122); }
                else if (t.isPaused) { statusLabel = "Paused"; badgeColor = Color.FromRgb(251, 186, 56); }
                else { statusLabel = "Ready"; badgeColor = Color.FromRgb(56, 189, 248); }
            }
            _statusBadgeText.Text = statusLabel;
            _statusBadge.Background = new SolidColorBrush(badgeColor);

            _pauseResumeBtn.Content = t.isPrinting ? "Pause Print" : "Resume Print";
            _pauseResumeBtn.IsEnabled = fresh && t.isConnected && (t.isPrinting || t.isPaused || t.printProgress > 0);
            _pauseResumeBtn.Opacity = _pauseResumeBtn.IsEnabled ? 1.0 : 0.45;

            _metricsText.Text = string.Format(
                "Progress:  {0:F1}%   |   Z-Height:  {1:F2} mm   |   Lines:  {2} / {3}\n" +
                "Hotend:    {4:F1}°C / {5:F0}°C        Bed:  {6:F1}°C / {7:F0}°C\n" +
                "Elapsed:   {8}        ETA:  {9}",
                t.printProgress, t.currentZ, t.currentLine, t.totalLines,
                t.hotendTemp, t.hotendTarget, t.bedTemp, t.bedTarget,
                string.IsNullOrEmpty(t.elapsedTime) ? "--" : t.elapsedTime,
                string.IsNullOrEmpty(t.liveEta) ? "--" : t.liveEta);

            DrawChart(_telemetryServer.GetHistorySnapshot());
        }

        private void DrawChart(List<TempSample> samples)
        {
            _chartCanvas.Children.Clear();
            double w = 376;
            double h = 100;

            if (samples == null || samples.Count < 2)
            {
                TextBlock empty = new TextBlock
                {
                    Text = "Collecting live thermal samples...",
                    FontSize = 11.5,
                    Foreground = new SolidColorBrush(Color.FromRgb(120, 130, 148))
                };
                Canvas.SetLeft(empty, 95);
                Canvas.SetTop(empty, 40);
                _chartCanvas.Children.Add(empty);
                return;
            }

            double maxTemp = 100;
            for (int i = 0; i < samples.Count; i++)
            {
                if (samples[i].Hotend > maxTemp) maxTemp = samples[i].Hotend;
                if (samples[i].Bed > maxTemp) maxTemp = samples[i].Bed;
            }
            maxTemp = Math.Max(100, Math.Ceiling(maxTemp / 50.0) * 50.0);

            Polyline hotendLine = new Polyline
            {
                Stroke = new SolidColorBrush(Color.FromRgb(248, 113, 113)),
                StrokeThickness = 2.0
            };
            Polyline bedLine = new Polyline
            {
                Stroke = new SolidColorBrush(Color.FromRgb(56, 189, 248)),
                StrokeThickness = 2.0
            };

            for (int i = 0; i < samples.Count; i++)
            {
                double x = (i / (double)(samples.Count - 1)) * w;
                double yH = h - Math.Max(0, Math.Min(1, samples[i].Hotend / maxTemp)) * (h - 10) - 5;
                double yB = h - Math.Max(0, Math.Min(1, samples[i].Bed / maxTemp)) * (h - 10) - 5;
                hotendLine.Points.Add(new Point(x, yH));
                bedLine.Points.Add(new Point(x, yB));
            }

            _chartCanvas.Children.Add(bedLine);
            _chartCanvas.Children.Add(hotendLine);
        }
    }
}
