using System;
using System.Collections.Generic;

namespace InfinityLayersWidget
{
    public enum ThemeMode
    {
        DarkGlass,
        AmoledBlack,
        LightFrost,
        AccentSync
    }

    public enum LayoutMode
    {
        Grid,
        Compact,
        Pill
    }

    public enum PlacementMode
    {
        Desktop,
        Normal,
        AlwaysOnTop
    }

    public enum CardKind
    {
        PrintProgress,
        HotendTemp,
        BedTemp
    }

    public class PrinterTelemetry
    {
        public bool isConnected { get; set; }
        public bool isPrinting { get; set; }
        public bool isPaused { get; set; }
        public bool isFilamentChangePause { get; set; }
        public bool isWaitingForClear { get; set; }
        public double printProgress { get; set; }
        public double hotendTemp { get; set; }
        public double hotendTarget { get; set; }
        public double bedTemp { get; set; }
        public double bedTarget { get; set; }
        public string liveEta { get; set; }
        public string elapsedTime { get; set; }
        public string fileName { get; set; }
        public string printerName { get; set; }
        public double currentZ { get; set; }
        public int currentLine { get; set; }
        public int totalLines { get; set; }
        public int currentCopy { get; set; }
        public int totalCopies { get; set; }
        public long timestamp { get; set; }

        public DateTime LastReceivedLocal { get; set; }

        public PrinterTelemetry()
        {
            liveEta = string.Empty;
            elapsedTime = string.Empty;
            fileName = string.Empty;
            printerName = "3D Printer";
            currentCopy = 1;
            totalCopies = 1;
            LastReceivedLocal = DateTime.MinValue;
        }

        public bool IsFresh(int staleSeconds)
        {
            if (LastReceivedLocal == DateTime.MinValue) return false;
            return (DateTime.Now - LastReceivedLocal).TotalSeconds <= staleSeconds;
        }
    }

    public class TempSample
    {
        public DateTime Time { get; set; }
        public double Hotend { get; set; }
        public double Bed { get; set; }
        public double Progress { get; set; }
    }

    public class EssentialCardData
    {
        public CardKind Kind { get; set; }
        public string Title { get; set; }
        public string SubLabel { get; set; }
        public string DisplayValue { get; set; }
        public int? RingPercent { get; set; }
        public bool IsActive { get; set; }
        public bool IsConnected { get; set; }
        public System.Windows.Media.Color OverrideAccent { get; set; }
        public System.Windows.Media.Color AccentColorSafe { get; set; }
        public bool HasOverrideAccent { get; set; }
        public string Tooltip { get; set; }
    }

    public class WidgetSettings
    {
        public PlacementMode Placement { get; set; }
        public bool AlwaysOnTop { get; set; }
        public bool ShowInTaskbar { get; set; }
        public LayoutMode Layout { get; set; }
        public ThemeMode Theme { get; set; }
        public bool LockPosition { get; set; }
        public bool ClickThrough { get; set; }
        public bool AutoHideFullscreen { get; set; }
        public bool HotkeyEnabled { get; set; }
        public double Opacity { get; set; }
        public double WindowLeft { get; set; }
        public double WindowTop { get; set; }
        public bool HasSavedPosition { get; set; }
        public bool StartWithWindows { get; set; }
        public bool NotifyPrintComplete { get; set; }
        public bool NotifyFilamentSwap { get; set; }
        public bool AutoStartCrealityBridge { get; set; }
        public string WebAppUrl { get; set; }
        public string CrealityDashboardUrl { get; set; }
        public int TelemetryPort { get; set; }

        public WidgetSettings()
        {
            Placement = PlacementMode.Desktop;
            AlwaysOnTop = false;
            ShowInTaskbar = false;
            Layout = LayoutMode.Grid;
            Theme = ThemeMode.DarkGlass;
            LockPosition = false;
            ClickThrough = false;
            AutoHideFullscreen = false;
            HotkeyEnabled = true;
            Opacity = 0.95;
            WindowLeft = double.NaN;
            WindowTop = double.NaN;
            HasSavedPosition = false;
            StartWithWindows = false;
            NotifyPrintComplete = true;
            NotifyFilamentSwap = true;
            AutoStartCrealityBridge = true;
            WebAppUrl = "http://localhost:5173/";
            CrealityDashboardUrl = "http://localhost:5174/";
            TelemetryPort = 17488;
        }
    }
}
