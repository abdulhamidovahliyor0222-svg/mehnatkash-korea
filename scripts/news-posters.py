# Our own topic posters for the home news slide (no Yonhap photos). Brand gradient + 8-point star ornament + Lucide-style icon (ISC licence).
import math, os
ICONS = {
 "jobs": '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
 "visa": '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
 "students": '<path d="M2 10l10-5 10 5-10 5z"/><path d="M22 10v6"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
 "economy": '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
 "weather": '<path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M19.07 4.93l-1.41 1.41M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
 "safety": '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
 "general": '<path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2"/><path d="M18 14h-8M15 18h-5M10 6h8v4h-8V6Z"/>',
}
HUE = {"jobs": "#FF5E3A", "visa": "#3AA0FF", "students": "#FFB23A", "economy": "#2BD39A", "weather": "#7FD3FF", "safety": "#FF7A9A", "general": "#FF5E3A"}
def star(cx, cy, r, op):
    pts = []
    for i in range(16):
        a = math.pi / 8 * i - math.pi / 2; rr = r if i % 2 == 0 else r * 0.42
        pts.append(f"{cx + rr * math.cos(a):.1f},{cy + rr * math.sin(a):.1f}")
    return f'<polygon points="{" ".join(pts)}" fill="none" stroke="#fff" stroke-opacity="{op}" stroke-width="2"/>'
os.makedirs("assets/news", exist_ok=True)
for k, ic in ICONS.items():
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4F12B8"/><stop offset=".5" stop-color="#7B2FF7"/><stop offset="1" stop-color="#FF5E3A"/></linearGradient>
<radialGradient id="h" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{HUE[k]}" stop-opacity=".55"/><stop offset="1" stop-color="{HUE[k]}" stop-opacity="0"/></radialGradient></defs>
<rect width="640" height="360" fill="url(#g)"/>
<circle cx="470" cy="170" r="210" fill="url(#h)"/><circle cx="80" cy="330" r="140" fill="#fff" fill-opacity=".06"/><circle cx="600" cy="20" r="90" fill="#fff" fill-opacity=".07"/>
{star(470, 175, 170, .10)}{star(470, 175, 120, .14)}{star(92, 70, 30, .35)}{star(560, 310, 16, .4)}
<circle cx="470" cy="175" r="86" fill="#fff" fill-opacity=".16" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>
<g transform="translate(410 115) scale(5)" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">{ic}</g>
<g fill="#fff" fill-opacity=".5"><circle cx="150" cy="190" r="3"/><circle cx="210" cy="110" r="2"/><circle cx="260" cy="250" r="2.5"/><circle cx="330" cy="70" r="2"/></g>
</svg>'''
    open(f"assets/news/{k}.svg", "w").write(svg)
print("ok", len(ICONS))
