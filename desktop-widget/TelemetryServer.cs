using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace InfinityLayersWidget
{
    public class TelemetryServer
    {
        private readonly int _port;
        private readonly Action<PrinterTelemetry> _onTelemetry;
        private readonly Queue<string> _commandQueue = new Queue<string>();
        private readonly List<TempSample> _history = new List<TempSample>();
        private readonly object _lock = new object();

        private TcpListener _listener;
        private Thread _acceptThread;
        private volatile bool _running;
        private PrinterTelemetry _latest = new PrinterTelemetry();
        private DateTime _lastHistorySample = DateTime.MinValue;

        public TelemetryServer(int port, Action<PrinterTelemetry> onTelemetry)
        {
            _port = port;
            _onTelemetry = onTelemetry;
        }

        public void Start()
        {
            if (_running) return;
            _running = true;
            _acceptThread = new Thread(AcceptLoop) { IsBackground = true };
            _acceptThread.Start();
        }

        public void Stop()
        {
            _running = false;
            try
            {
                if (_listener != null) _listener.Stop();
            }
            catch { }
        }

        public void EnqueueCommand(string command)
        {
            if (string.IsNullOrEmpty(command)) return;
            lock (_lock)
            {
                _commandQueue.Enqueue(command);
            }
        }

        public PrinterTelemetry GetLatest()
        {
            lock (_lock) { return _latest; }
        }

        public List<TempSample> GetHistorySnapshot()
        {
            lock (_lock) { return new List<TempSample>(_history); }
        }

        private void AcceptLoop()
        {
            try
            {
                _listener = new TcpListener(IPAddress.Loopback, _port);
                _listener.Start();
            }
            catch (Exception ex)
            {
                SettingsStore.LogError("TelemetryServer.Start", ex);
                return;
            }

            while (_running)
            {
                try
                {
                    TcpClient client = _listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(HandleClient, client);
                }
                catch
                {
                    if (!_running) break;
                    Thread.Sleep(50);
                }
            }
        }

        private void HandleClient(object state)
        {
            TcpClient client = (TcpClient)state;
            try
            {
                client.ReceiveTimeout = 3000;
                client.SendTimeout = 3000;

                using (NetworkStream stream = client.GetStream())
                {
                    byte[] buffer = new byte[16384];
                    MemoryStream ms = new MemoryStream();
                    int contentLength = -1;
                    int headerEndIndex = -1;

                    while (true)
                    {
                        int read = stream.Read(buffer, 0, buffer.Length);
                        if (read <= 0) break;
                        ms.Write(buffer, 0, read);

                        if (headerEndIndex == -1)
                        {
                            byte[] current = ms.ToArray();
                            headerEndIndex = FindHeaderEnd(current);
                            if (headerEndIndex != -1)
                            {
                                string headerText = Encoding.ASCII.GetString(current, 0, headerEndIndex);
                                contentLength = ParseContentLength(headerText);
                            }
                        }

                        if (headerEndIndex != -1)
                        {
                            int bodyBytes = (int)ms.Length - headerEndIndex;
                            if (contentLength <= 0 || bodyBytes >= contentLength)
                            {
                                break;
                            }
                        }

                        if (ms.Length > 262144) break;
                    }

                    byte[] raw = ms.ToArray();
                    if (headerEndIndex == -1) return;

                    string headers = Encoding.ASCII.GetString(raw, 0, headerEndIndex);
                    string firstLine = headers.Split(new[] { "\r\n" }, StringSplitOptions.None)[0];
                    string[] parts = firstLine.Split(' ');
                    string method = parts.Length > 0 ? parts[0].ToUpperInvariant() : "GET";
                    string path = parts.Length > 1 ? parts[1] : "/";

                    if (method == "OPTIONS")
                    {
                        WriteHttpResponse(stream, 204, "No Content", "");
                        return;
                    }

                    if (method == "POST" && path.StartsWith("/telemetry"))
                    {
                        int bodyLen = Math.Max(0, Math.Min(contentLength > 0 ? contentLength : raw.Length - headerEndIndex, raw.Length - headerEndIndex));
                        string body = Encoding.UTF8.GetString(raw, headerEndIndex, bodyLen);

                        JavaScriptSerializer serializer = new JavaScriptSerializer();
                        PrinterTelemetry data = serializer.Deserialize<PrinterTelemetry>(body);
                        string pendingCmd = null;

                        if (data != null)
                        {
                            data.LastReceivedLocal = DateTime.Now;
                            lock (_lock)
                            {
                                _latest = data;
                                if ((DateTime.Now - _lastHistorySample).TotalSeconds >= 2.0)
                                {
                                    _lastHistorySample = DateTime.Now;
                                    _history.Add(new TempSample
                                    {
                                        Time = DateTime.Now,
                                        Hotend = data.hotendTemp,
                                        Bed = data.bedTemp,
                                        Progress = data.printProgress
                                    });
                                    if (_history.Count > 240)
                                    {
                                        _history.RemoveAt(0);
                                    }
                                }
                                if (_commandQueue.Count > 0)
                                {
                                    pendingCmd = _commandQueue.Dequeue();
                                }
                            }

                            if (_onTelemetry != null)
                            {
                                _onTelemetry(data);
                            }
                        }

                        string respJson = pendingCmd != null
                            ? string.Format("{{\"ok\":true,\"command\":\"{0}\"}}", EscapeJson(pendingCmd))
                            : "{\"ok\":true,\"command\":null}";
                        WriteHttpResponse(stream, 200, "OK", respJson);
                        return;
                    }

                    // GET /status fallback
                    string snapshotJson;
                    lock (_lock)
                    {
                        JavaScriptSerializer serializer = new JavaScriptSerializer();
                        snapshotJson = serializer.Serialize(_latest);
                    }
                    WriteHttpResponse(stream, 200, "OK", snapshotJson);
                }
            }
            catch (Exception ex)
            {
                SettingsStore.LogError("TelemetryServer.HandleClient", ex);
            }
            finally
            {
                try { client.Close(); } catch { }
            }
        }

        private static int FindHeaderEnd(byte[] bytes)
        {
            for (int i = 0; i <= bytes.Length - 4; i++)
            {
                if (bytes[i] == 13 && bytes[i + 1] == 10 && bytes[i + 2] == 13 && bytes[i + 3] == 10)
                {
                    return i + 4;
                }
            }
            return -1;
        }

        private static int ParseContentLength(string headers)
        {
            string[] lines = headers.Split(new[] { "\r\n" }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < lines.Length; i++)
            {
                if (lines[i].StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase))
                {
                    int len;
                    if (int.TryParse(lines[i].Substring(15).Trim(), out len)) return len;
                }
            }
            return 0;
        }

        private static void WriteHttpResponse(NetworkStream stream, int code, string reason, string jsonBody)
        {
            byte[] bodyBytes = Encoding.UTF8.GetBytes(jsonBody ?? "");
            StringBuilder sb = new StringBuilder();
            sb.AppendFormat("HTTP/1.1 {0} {1}\r\n", code, reason);
            sb.Append("Access-Control-Allow-Origin: *\r\n");
            sb.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
            sb.Append("Access-Control-Allow-Headers: Content-Type\r\n");
            sb.Append("Access-Control-Allow-Private-Network: true\r\n");
            sb.Append("Connection: close\r\n");
            if (bodyBytes.Length > 0)
            {
                sb.Append("Content-Type: application/json; charset=utf-8\r\n");
            }
            sb.AppendFormat("Content-Length: {0}\r\n\r\n", bodyBytes.Length);

            byte[] headerBytes = Encoding.ASCII.GetBytes(sb.ToString());
            stream.Write(headerBytes, 0, headerBytes.Length);
            if (bodyBytes.Length > 0)
            {
                stream.Write(bodyBytes, 0, bodyBytes.Length);
            }
            stream.Flush();
        }

        private static string EscapeJson(string s)
        {
            return (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"");
        }
    }
}
