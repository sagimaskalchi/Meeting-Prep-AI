"""בונה קובץ יחיד MeetingPrep.html (עיצוב + קוד + ספריות מוטמעים) מתוך index.html.
קובץ יחיד עובד גם כשפותחים אותו ישירות מתוך ZIP.   הרצה: python3 tools/build.py"""
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / 'index.html').read_text(encoding='utf-8')

def css(m):
    return '<style>\n' + (root / m.group(1)).read_text(encoding='utf-8') + '\n</style>'
def js(m):
    code = (root / m.group(1)).read_text(encoding='utf-8').replace('</script', '<\\/script')
    return '<script>\n' + code + '\n</script>'

html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', css, html)
html = re.sub(r'<script src="([^"]+)"></script>', js, html)
html = html.replace('<head>', '<head>\n  <!-- נבנה אוטומטית מ-index.html באמצעות tools/build.py - לא לערוך ידנית -->', 1)
assert 'src="assets' not in html and 'href="assets' not in html
(root / 'MeetingPrep.html').write_text(html, encoding='utf-8')
print('MeetingPrep.html', round(len(html.encode()) / 1024), 'KB')
