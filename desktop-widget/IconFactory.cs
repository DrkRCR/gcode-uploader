using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace InfinityLayersWidget
{
    public static class IconFactory
    {
        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        private static extern bool DestroyIcon(IntPtr handle);

        public static ImageSource GetAppWindowIcon()
        {
            try
            {
                string exePath = System.Reflection.Assembly.GetExecutingAssembly().Location;
                using (Icon ico = Icon.ExtractAssociatedIcon(exePath))
                {
                    if (ico != null)
                    {
                        ImageSource src = Imaging.CreateBitmapSourceFromHIcon(
                            ico.Handle,
                            Int32Rect.Empty,
                            BitmapSizeOptions.FromEmptyOptions());
                        src.Freeze();
                        return src;
                    }
                }
            }
            catch { }
            return null;
        }

        // Crisp 24x24 line-art geometries matched to the Cell Lookout aesthetic
        public static Geometry GetCardGeometry(CardKind kind)
        {
            string data;
            switch (kind)
            {
                case CardKind.PrintProgress:
                    // Extruder nozzle + extruded layer lines
                    data = "M7,3 H17 V8 L13.5,13 H10.5 L7,8 Z M11,13 V15.5 H13 V13 M4,18 H18 A2,2 0 0,1 18,21 H6 A1.5,1.5 0 0,1 6,18";
                    break;
                case CardKind.HotendTemp:
                    // Crisp stylized flame / heatwave
                    data = "M12,2.5 C12,2.5 17.5,7.2 17.5,12.8 A5.5,5.5 0 1,1 6.5,12.8 C6.5,9.6 8.3,7.3 9.7,5.8 C9.8,7.9 11,9 11,9 C11,9 10.6,5.8 12,2.5 Z M12,18.5 A2.5,2.5 0 0,0 14.5,16 C14.5,14.5 13.2,13.5 12,12 C10.8,13.5 9.5,14.5 9.5,16 A2.5,2.5 0 0,0 12,18.5 Z";
                    break;
                case CardKind.BedTemp:
                    // Heated build plate + rising heat waves
                    data = "M3,15.5 H21 V18.5 H3 Z M6,18.5 V20.5 M18,18.5 V20.5 M7.5,12.5 C6.5,11 8.5,9.5 7.5,8 M12,12.5 C11,11 13,9.5 12,8 M16.5,12.5 C15.5,11 17.5,9.5 16.5,8";
                    break;
                default:
                    data = "M12,4 L20,8.5 L12,13 L4,8.5 Z M4,12.5 L12,17 L20,12.5 M4,16.5 L12,21 L20,16.5";
                    break;
            }
            return Geometry.Parse(data);
        }

        // Top 12-o'clock active status spark (matches reference lightning notch)
        public static Geometry GetActiveSparkGeometry()
        {
            return Geometry.Parse("M13.5,2 L5,13 H11.5 L10.5,22 L19,11 H12.5 Z");
        }

        public static Geometry GetWebAppGeometry()
        {
            return Geometry.Parse("M12,3 A9,9 0 1,0 12,21 A9,9 0 1,0 12,3 Z M3.5,12 H20.5 M12,3 C14.8,5.8 14.8,18.2 12,21 C9.2,18.2 9.2,5.8 12,3 Z");
        }

        public static Geometry GetBeepGeometry()
        {
            return Geometry.Parse("M18,14 V10 A6,6 0 0,0 6,10 V14 L4,17 H20 Z M10,18.5 A2,2 0 0,0 14,18.5");
        }

        public static Geometry GetSettingsGeometry()
        {
            return Geometry.Parse("M12,8.5 A3.5,3.5 0 1,0 12,15.5 A3.5,3.5 0 1,0 12,8.5 Z M10.4,3 H13.6 L14.1,5.2 A6.8,6.8 0 0,1 16,6.3 L18,5.3 L20.2,7.5 L19.2,9.5 A6.8,6.8 0 0,1 20.3,11.4 L22,11.9 V15.1 L19.8,15.6 A6.8,6.8 0 0,1 18.7,17.5 L19.7,19.5 L17.5,21.7 L15.5,20.7 A6.8,6.8 0 0,1 13.6,21.8 L13.1,23.5 H9.9 L9.4,21.3 A6.8,6.8 0 0,1 7.5,20.2 L5.5,21.2 L3.3,19 L4.3,17 A6.8,6.8 0 0,1 3.2,15.1 L1.5,14.6 V11.4 L3.7,10.9 A6.8,6.8 0 0,1 4.8,9 L3.8,7 L6,4.8 L8,5.8 A6.8,6.8 0 0,1 9.9,4.7 Z");
        }

        public static Geometry GetPinGeometry()
        {
            return Geometry.Parse("M14.5,3.5 L20.5,9.5 L18.5,11.5 L17,10.5 L13.5,14 L14,16 L12.5,17.5 L9.5,14.5 L4,20 L9.5,14.5 L6.5,11.5 L8,10 L10,10.5 L13.5,7 L12.5,5.5 Z");
        }

        public static Geometry GetCloseGeometry()
        {
            return Geometry.Parse("M6.5,6.5 L17.5,17.5 M17.5,6.5 L6.5,17.5");
        }

        public static Icon CreateTrayIcon(double? progress, bool isConnected, bool isPaused)
        {
            using (Bitmap bmp = new Bitmap(32, 32))
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(System.Drawing.Color.Transparent);

                using (System.Drawing.Brush bg = new SolidBrush(System.Drawing.Color.FromArgb(245, 22, 28, 36)))
                {
                    g.FillEllipse(bg, 1, 1, 30, 30);
                }

                System.Drawing.Color accent = System.Drawing.Color.FromArgb(100, 116, 139);
                if (isConnected)
                {
                    accent = isPaused
                        ? System.Drawing.Color.FromArgb(251, 186, 56)
                        : System.Drawing.Color.FromArgb(61, 224, 122);
                }

                using (System.Drawing.Pen pen = new System.Drawing.Pen(System.Drawing.Color.FromArgb(70, 255, 255, 255), 3f))
                {
                    g.DrawEllipse(pen, 5, 5, 22, 22);
                }

                float sweep = progress.HasValue ? (float)(Math.Max(0, Math.Min(100, progress.Value)) / 100.0) * 360f : (isConnected ? 360f : 90f);
                if (sweep > 1f)
                {
                    using (System.Drawing.Pen accentPen = new System.Drawing.Pen(accent, 3f))
                    {
                        accentPen.StartCap = LineCap.Round;
                        accentPen.EndCap = LineCap.Round;
                        g.DrawArc(accentPen, 5, 5, 22, 22, -90f, sweep);
                    }
                }

                using (System.Drawing.Brush dot = new SolidBrush(accent))
                {
                    g.FillEllipse(dot, 12, 12, 8, 8);
                }

                IntPtr hIcon = bmp.GetHicon();
                try
                {
                    using (Icon tmp = Icon.FromHandle(hIcon))
                    {
                        return (Icon)tmp.Clone();
                    }
                }
                finally
                {
                    DestroyIcon(hIcon);
                }
            }
        }
    }
}
