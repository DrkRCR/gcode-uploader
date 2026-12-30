using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading;

namespace InfinityLayersWidget
{
    public class CrealityBridgeManager
    {
        private readonly object _sync = new object();
        private Process _managedProcess;
        private readonly string _appDir;
        private readonly string _startJs;
        private readonly string _logFile;
        private readonly string _healthUrl;
        private readonly string _dashboardUrl;

        public CrealityBridgeManager(string dashboardUrl)
        {
            string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location) ?? AppDomain.CurrentDomain.BaseDirectory;
            string repoRoot = Path.GetFullPath(Path.Combine(exeDir, ".."));
            _appDir = Path.Combine(repoRoot, "creality-print-edition");
            _startJs = Path.Combine(_appDir, "server", "start.js");
            _logFile = Path.Combine(_appDir, "bridge.log");
            _dashboardUrl = string.IsNullOrWhiteSpace(dashboardUrl) ? "http://localhost:5174/" : dashboardUrl;
            _healthUrl = "http://127.0.0.1:5174/api/bridge/info";
        }

        public string DashboardUrl
        {
            get { return _dashboardUrl; }
        }

        public bool Exists
        {
            get { return File.Exists(_startJs); }
        }

        public bool IsRunning()
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(_healthUrl);
                req.Method = "GET";
                req.Timeout = 450;
                req.ReadWriteTimeout = 450;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    return resp.StatusCode == HttpStatusCode.OK;
                }
            }
            catch
            {
                return false;
            }
        }

        public bool Start(out string message)
        {
            if (!Exists)
            {
                message = "Could not find creality-print-edition\\server\\start.js";
                return false;
            }

            if (IsRunning())
            {
                message = "Creality Print Bridge is already running.";
                return true;
            }

            string nodeExe = ResolveNodePath();
            if (string.IsNullOrEmpty(nodeExe))
            {
                message = "Node.js not found. Install Node.js to start the bridge.";
                return false;
            }

            lock (_sync)
            {
                try
                {
                    // UseShellExecute = true prevents child cmd.exe/node.exe from inheriting
                    // open TCP listening sockets (17488) on .NET Framework 4.x.
                    string cmdArgs = string.Format("/s /c \"\"{0}\" \"{1}\" >> \"{2}\" 2>&1\"", nodeExe, _startJs, _logFile);
                    ProcessStartInfo psi = new ProcessStartInfo
                    {
                        FileName = "cmd.exe",
                        Arguments = cmdArgs,
                        WorkingDirectory = _appDir,
                        UseShellExecute = true,
                        WindowStyle = ProcessWindowStyle.Hidden
                    };
                    _managedProcess = Process.Start(psi);
                }
                catch (Exception ex)
                {
                    SettingsStore.LogError("CrealityBridgeManager.Start", ex);
                    message = "Failed to start bridge: " + ex.Message;
                    return false;
                }
            }

            // Wait briefly for server to listen
            for (int i = 0; i < 20; i++)
            {
                Thread.Sleep(250);
                if (IsRunning())
                {
                    message = "Creality Print Bridge started (:80/:9999/:7125).";
                    return true;
                }
            }

            message = "Bridge launched; check creality-print-edition\\bridge.log if not ready.";
            return true;
        }

        public void Stop(bool onlyIfManaged)
        {
            lock (_sync)
            {
                if (_managedProcess != null)
                {
                    try
                    {
                        if (!_managedProcess.HasExited)
                        {
                            KillProcessTree(_managedProcess.Id);
                        }
                    }
                    catch { }
                    finally
                    {
                        try { _managedProcess.Dispose(); } catch { }
                        _managedProcess = null;
                    }
                }
            }

            if (!onlyIfManaged)
            {
                KillExternalBridgeProcesses();
            }
        }

        public void OpenDashboardAsync(Action<bool, string> onDone)
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                string msg;
                bool ok = true;
                if (!IsRunning())
                {
                    ok = Start(out msg);
                }
                else
                {
                    msg = "Opened Creality Print dashboard.";
                }

                try
                {
                    Process.Start(_dashboardUrl);
                }
                catch (Exception ex)
                {
                    ok = false;
                    msg = "Could not open browser: " + ex.Message;
                }

                if (onDone != null) onDone(ok, msg);
            });
        }

        private static string ResolveNodePath()
        {
            string standard = @"C:\Program Files\nodejs\node.exe";
            if (File.Exists(standard)) return standard;

            string standardX86 = @"C:\Program Files (x86)\nodejs\node.exe";
            if (File.Exists(standardX86)) return standardX86;

            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? string.Empty;
            string[] dirs = pathEnv.Split(';');
            for (int i = 0; i < dirs.Length; i++)
            {
                string d = dirs[i].Trim();
                if (string.IsNullOrEmpty(d)) continue;
                try
                {
                    string candidate = Path.Combine(d, "node.exe");
                    if (File.Exists(candidate)) return candidate;
                }
                catch { }
            }
            return null;
        }

        private static void KillProcessTree(int pid)
        {
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = "taskkill.exe",
                    Arguments = string.Format("/PID {0} /T /F", pid),
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                using (Process p = Process.Start(psi))
                {
                    if (p != null) p.WaitForExit(3000);
                }
            }
            catch { }
        }

        private static void KillExternalBridgeProcesses()
        {
            try
            {
                string ps = "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*creality-print-edition*start.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }";
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -Command \"" + ps.Replace("\"", "\\\"") + "\"",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                using (Process p = Process.Start(psi))
                {
                    if (p != null) p.WaitForExit(4000);
                }
            }
            catch (Exception ex)
            {
                SettingsStore.LogError("CrealityBridgeManager.KillExternal", ex);
            }
        }
    }
}
