using System;
using System.IO;
using System.Reflection;
using System.Web.Script.Serialization;
using Microsoft.Win32;

namespace InfinityLayersWidget
{
    public static class SettingsStore
    {
        private const string RunRegistryPath = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "InfinityLayersWidget";

        public static string SettingsDirectory
        {
            get
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                return Path.Combine(appData, "InfinityLayersWidget");
            }
        }

        public static string SettingsFilePath
        {
            get { return Path.Combine(SettingsDirectory, "settings.json"); }
        }

        public static string ErrorLogPath
        {
            get { return Path.Combine(SettingsDirectory, "error.log"); }
        }

        public static WidgetSettings Load()
        {
            try
            {
                if (File.Exists(SettingsFilePath))
                {
                    string json = File.ReadAllText(SettingsFilePath);
                    JavaScriptSerializer serializer = new JavaScriptSerializer();
                    WidgetSettings loaded = serializer.Deserialize<WidgetSettings>(json);
                    if (loaded != null)
                    {
                        if (loaded.Opacity < 0.45) loaded.Opacity = 0.45;
                        if (loaded.Opacity > 1.0) loaded.Opacity = 1.0;
                        if (loaded.TelemetryPort < 1024 || loaded.TelemetryPort > 65535) loaded.TelemetryPort = 17488;
                        if (string.IsNullOrWhiteSpace(loaded.WebAppUrl)) loaded.WebAppUrl = "http://localhost:5173/";
                        loaded.StartWithWindows = IsStartupEnabled();
                        return loaded;
                    }
                }
            }
            catch (Exception ex)
            {
                LogError("SettingsStore.Load", ex);
            }

            WidgetSettings defaults = new WidgetSettings();
            defaults.StartWithWindows = IsStartupEnabled();
            return defaults;
        }

        public static void Save(WidgetSettings settings)
        {
            try
            {
                if (!Directory.Exists(SettingsDirectory))
                {
                    Directory.CreateDirectory(SettingsDirectory);
                }

                JavaScriptSerializer serializer = new JavaScriptSerializer();
                string json = serializer.Serialize(settings);
                File.WriteAllText(SettingsFilePath, json);
            }
            catch (Exception ex)
            {
                LogError("SettingsStore.Save", ex);
            }
        }

        public static bool IsStartupEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunRegistryPath, false))
                {
                    if (key == null) return false;
                    object val = key.GetValue(RunValueName);
                    return val != null && !string.IsNullOrEmpty(val.ToString());
                }
            }
            catch
            {
                return false;
            }
        }

        public static void SetStartupEnabled(bool enable)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunRegistryPath, true))
                {
                    if (key == null) return;
                    if (enable)
                    {
                        string exePath = Assembly.GetExecutingAssembly().Location;
                        key.SetValue(RunValueName, "\"" + exePath + "\"");
                    }
                    else
                    {
                        key.DeleteValue(RunValueName, false);
                    }
                }
            }
            catch (Exception ex)
            {
                LogError("SettingsStore.SetStartupEnabled", ex);
            }
        }

        public static void LogError(string context, Exception ex)
        {
            try
            {
                if (!Directory.Exists(SettingsDirectory))
                {
                    Directory.CreateDirectory(SettingsDirectory);
                }
                string msg = string.Format("[{0:yyyy-MM-dd HH:mm:ss}] {1}: {2}\r\n", DateTime.Now, context, ex);
                File.AppendAllText(ErrorLogPath, msg);
            }
            catch { }
        }
    }
}
