export type FileType = 'image' | 'pdf' | 'office' | 'video' | 'audio' | 'archive' | 'code' | 'text' | 'folder' | 'design';

export interface VFile {
  id: string;
  name: string;
  ext: string;
  type: FileType;
  size: string;
  sizeBytes: number;
  modified: string;
  dimensions?: string;
  imageUrl?: string;
  duration?: string;
  pages?: number;
  color: string;
  bg: string;
  folderStats?: { files: number; folders: number; total: string };
  archiveTree?: { name: string; size: string; ratio: string; children?: { name: string; size: string; ratio: string }[] }[];
  codeContent?: string;
  codeLang?: string;
}

export const FILES: VFile[] = [
  {
    id: 'f1', name: 'sunset-mountains.png', ext: 'PNG', type: 'image', size: '4.2 MB', sizeBytes: 4404019, modified: 'اليوم، 10:24 ص', dimensions: '6000 × 4000',
    imageUrl: 'https://images.pexels.com/photos/939726/pexels-photo-939726.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200', color: '#f59e0b', bg: 'bg-amber-500'
  },
  {
    id: 'f2', name: 'golden-hour.jpg', ext: 'JPG', type: 'image', size: '2.8 MB', sizeBytes: 2936012, modified: 'أمس، 6:41 م', dimensions: '6240 × 4160',
    imageUrl: 'https://images.pexels.com/photos/34513902/pexels-photo-34513902.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200', color: '#f97316', bg: 'bg-orange-500'
  },
  {
    id: 'f3', name: 'twilight-peak.webp', ext: 'WEBP', type: 'image', size: '1.1 MB', sizeBytes: 1153433, modified: '12 مايو 2026', dimensions: '9504 × 5346',
    imageUrl: 'https://images.pexels.com/photos/15389322/pexels-photo-15389322.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200', color: '#8b5cf6', bg: 'bg-violet-500'
  },
  {
    id: 'f4', name: 'brand-logo.svg', ext: 'SVG', type: 'image', size: '18 KB', sizeBytes: 18432, modified: '10 مايو 2026', dimensions: '1024 × 1024', color: '#06b6d4', bg: 'bg-cyan-500'
  },
  {
    id: 'f5', name: 'hero-banner.psd', ext: 'PSD', type: 'design', size: '248 MB', sizeBytes: 260046848, modified: '9 مايو 2026', dimensions: '8000 × 4500',
    imageUrl: 'https://images.pexels.com/photos/4348375/pexels-photo-4348375.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200', color: '#3b82f6', bg: 'bg-blue-600'
  },
  {
    id: 'f6', name: 'illustration.ai', ext: 'AI', type: 'design', size: '42 MB', sizeBytes: 44040192, modified: '8 مايو 2026', dimensions: 'Vector', color: '#f97316', bg: 'bg-orange-600'
  },
  {
    id: 'f7', name: 'photo-studio.raw', ext: 'RAW', type: 'design', size: '68 MB', sizeBytes: 71303168, modified: '7 مايو 2026', dimensions: '8256 × 5504',
    imageUrl: 'https://images.pexels.com/photos/7383644/pexels-photo-7383644.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200', color: '#64748b', bg: 'bg-slate-500'
  },
  {
    id: 'f8', name: 'annual-report.pdf', ext: 'PDF', type: 'pdf', size: '8.6 MB', sizeBytes: 9017753, modified: 'اليوم، 9:02 ص', pages: 12, color: '#ef4444', bg: 'bg-red-500'
  },
  {
    id: 'f9', name: 'quarterly-budget.xlsx', ext: 'XLSX', type: 'office', size: '340 KB', sizeBytes: 348160, modified: '11 مايو 2026', color: '#22c55e', bg: 'bg-green-600'
  },
  {
    id: 'f10', name: 'product-launch.pptx', ext: 'PPTX', type: 'office', size: '12.4 MB', sizeBytes: 13002342, modified: '10 مايو 2026', pages: 18, color: '#f97316', bg: 'bg-orange-500'
  },
  {
    id: 'f11', name: 'client-contract.docx', ext: 'DOCX', type: 'office', size: '96 KB', sizeBytes: 98304, modified: '6 مايو 2026', pages: 6, color: '#3b82f6', bg: 'bg-blue-500'
  },
  {
    id: 'f12', name: 'intro-teaser.mp4', ext: 'MP4', type: 'video', size: '156 MB', sizeBytes: 163577856, modified: 'اليوم، 8:15 ص', duration: '02:47', dimensions: '1920 × 1080',
    imageUrl: 'https://images.pexels.com/photos/20641719/pexels-photo-20641719.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200', color: '#8b5cf6', bg: 'bg-violet-600'
  },
  {
    id: 'f13', name: 'podcast-ep12.mp3', ext: 'MP3', type: 'audio', size: '24 MB', sizeBytes: 25165824, modified: '5 مايو 2026', duration: '48:12', color: '#ec4899', bg: 'bg-pink-500'
  },
  {
    id: 'f14', name: 'behind-scenes.mkv', ext: 'MKV', type: 'video', size: '1.2 GB', sizeBytes: 1288490188, modified: '4 مايو 2026', duration: '12:05', dimensions: '3840 × 2160',
    imageUrl: 'https://images.pexels.com/photos/6915292/pexels-photo-6915292.jpeg?auto=compress&cs=tinysrgb&fit=crop&h=627&w=1200', color: '#6366f1', bg: 'bg-indigo-500'
  },
  {
    id: 'f15', name: 'project-assets.zip', ext: 'ZIP', type: 'archive', size: '84 MB', sizeBytes: 88080384, modified: 'اليوم، 7:30 ص', color: '#eab308', bg: 'bg-yellow-500',
    archiveTree: [
      { name: 'src/', size: '—', ratio: '—', children: [{ name: 'App.tsx', size: '48 KB', ratio: '72%' }, { name: 'PreviewWindow.cs', size: '112 KB', ratio: '68%' }, { name: 'HookManager.cs', size: '24 KB', ratio: '65%' }] },
      { name: 'assets/', size: '—', ratio: '—', children: [{ name: 'logo.png', size: '1.2 MB', ratio: '12%' }, { name: 'wallpaper.jpg', size: '4.8 MB', ratio: '8%' }, { name: 'icons/', size: '—', ratio: '—' }] },
      { name: 'docs/', size: '—', ratio: '—', children: [{ name: 'README.md', size: '12 KB', ratio: '58%' }, { name: 'API.md', size: '34 KB', ratio: '61%' }] },
      { name: 'FastLock.sln', size: '8 KB', ratio: '44%' },
      { name: 'FastLock.csproj', size: '4 KB', ratio: '52%' },
    ]
  },
  {
    id: 'f16', name: 'backup-2026.7z', ext: '7Z', type: 'archive', size: '2.4 GB', sizeBytes: 2576980377, modified: '3 مايو 2026', color: '#a855f7', bg: 'bg-purple-500',
    archiveTree: [
      { name: 'Documents/', size: '—', ratio: '—', children: [{ name: 'report.pdf', size: '8.6 MB', ratio: '22%' }, { name: 'notes.txt', size: '44 KB', ratio: '71%' }] },
      { name: 'Photos/', size: '—', ratio: '—', children: [{ name: 'sunset.png', size: '4.2 MB', ratio: '9%' }, { name: 'studio.raw', size: '68 MB', ratio: '31%' }] },
      { name: 'Code/', size: '—', ratio: '—', children: [{ name: 'App.cs', size: '18 KB', ratio: '64%' }] },
    ]
  },
  {
    id: 'f17', name: 'PreviewWindow.cs', ext: 'CS', type: 'code', size: '18 KB', sizeBytes: 18432, modified: 'اليوم، 11:12 ص', color: '#7c3aed', bg: 'bg-violet-600', codeLang: 'C#',
    codeContent: `using System;
using System.Windows;
using System.Windows.Media;

namespace ALG.FastLock
{
    /// <summary>
    /// نافذة المعاينة الفورية — Mica / Acrylic
    /// </summary>
    public class PreviewWindow : Window
    {
        private readonly HookManager _hook;
        private bool _isPinned = false;

        public PreviewWindow(string filePath)
        {
            InitializeComponent();
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Topmost = _isPinned;
            ShowInTaskbar = false;
        }

        public void ShowPreview()
        {
            // تحميل المحتوى خلال أجزاء من الثانية
            Dispatcher.BeginInvoke(() =>
            {
                RenderContent(filePath);
                Show();
            });
        }

        private void OnKeyDown(object sender, KeyEventArgs e)
        {
            if (e.Key == Key.Space) Toggle();
            if (e.Key == Key.Escape) Close();
            if (e.Key == Key.Enter) OpenDefault();
        }
    }
}`
  },
  {
    id: 'f18', name: 'script.py', ext: 'PY', type: 'code', size: '6 KB', sizeBytes: 6144, modified: '10 مايو 2026', color: '#eab308', bg: 'bg-yellow-500', codeLang: 'Python',
    codeContent: `import os
import json

def scan_folder(path):
    """مسح المجلد واستخراج معلومات الملفات"""
    files = []
    for root, dirs, filenames in os.walk(path):
        for name in filenames:
            full = os.path.join(root, name)
            files.append({
                "name": name,
                "size": os.path.getsize(full),
                "modified": os.path.getmtime(full)
            })
    return files

if __name__ == "__main__":
    result = scan_folder("./Projects")
    print(json.dumps(result, indent=2))`
  },
  {
    id: 'f19', name: 'config.json', ext: 'JSON', type: 'code', size: '2 KB', sizeBytes: 2048, modified: '9 مايو 2026', color: '#22c55e', bg: 'bg-green-500', codeLang: 'JSON',
    codeContent: `{
  "app": "ALG-FASTLOCK",
  "version": "1.0.0",
  "framework": ".NET 8",
  "ui": {
    "theme": "mica",
    "darkMode": "auto",
    "font": "Cairo",
    "cornerRadius": 16
  },
  "preview": {
    "hotkey": "Space",
    "closeKey": "Escape",
    "navigateKeys": ["ArrowUp", "ArrowDown"],
    "alwaysOnTop": true
  },
  "startup": {
    "runAtStartup": true,
    "minimizeToTray": true
  }
}`
  },
  {
    id: 'f20', name: 'meeting-notes.txt', ext: 'TXT', type: 'text', size: '8 KB', sizeBytes: 8192, modified: 'اليوم، 9:45 ص', color: '#94a3b8', bg: 'bg-slate-400',
    codeContent: `اجتماع مراجعة المنتج — 12 مايو 2026
=====================================

1. إطلاق ALG-FASTLOCK الإصدار 1.0 الأسبوع القادم
2. تحسين سرعة المعاينة للملفات الكبيرة (PSD / RAW)
3. إضافة دعم WebView2 لملفات Office
4. اختبار Hook على Windows 10 و 11

ملاحظات:
- يجب أن تكون المعاينة أقل من 100ms
- دعم كامل للعربية مع خط Cairo
- الوضع الليلي التلقائي حسب النظام`
  },
  {
    id: 'f21', name: 'sales-data.csv', ext: 'CSV', type: 'code', size: '124 KB', sizeBytes: 126976, modified: '8 مايو 2026', color: '#10b981', bg: 'bg-emerald-500', codeLang: 'CSV',
    codeContent: `الشهر,المبيعات,العملاء,النمو
يناير,45200,312,+8.2%
فبراير,48900,340,+8.2%
مارس,52300,378,+7.0%
أبريل,56100,401,+7.3%
مايو,59800,445,+6.6%
يونيو,63400,489,+6.0%`
  },
  {
    id: 'f22', name: 'Projects', ext: 'FOLDER', type: 'folder', size: '1.8 GB', sizeBytes: 1932735283, modified: 'اليوم، 10:00 ص', color: '#eab308', bg: 'bg-yellow-400',
    folderStats: { files: 342, folders: 28, total: '1.8 GB' }
  },
  {
    id: 'f23', name: 'Photos-2026', ext: 'FOLDER', type: 'folder', size: '12.4 GB', sizeBytes: 13314398656, modified: 'أمس، 5:20 م', color: '#eab308', bg: 'bg-yellow-400',
    folderStats: { files: 1240, folders: 46, total: '12.4 GB' }
  },
  {
    id: 'f24', name: 'Music', ext: 'FOLDER', type: 'folder', size: '3.2 GB', sizeBytes: 3435973836, modified: '6 مايو 2026', color: '#eab308', bg: 'bg-yellow-400',
    folderStats: { files: 89, folders: 12, total: '3.2 GB' }
  },
];

export const TYPE_LABEL: Record<FileType, string> = {
  image: 'صورة', pdf: 'مستند PDF', office: 'مستند Office', video: 'فيديو', audio: 'صوت',
  archive: 'أرشيف مضغوط', code: 'كود برمجي', text: 'ملف نصي', folder: 'مجلد', design: 'ملف تصميم'
};
