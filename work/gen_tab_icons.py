# -*- coding: utf-8 -*-
"""
tabBar 图标透明化 + 暗色版生成
原 images/tab/*.png 为白底 RGB（无 alpha），暗色 tabBar 上呈白色方块，非常突兀。
原理：白底纯色图标，像素 = mix(glyph, white, a)，反解 a 后重着色输出：
  亮色组（覆盖 images/tab/）：未选中 #AAB39F / 选中 #4A6B3A（与 setTabBarStyle 亮色一致）
  暗色组（输出 images/tab-dark/）：未选中 #6B7566 / 选中 #A9C88C（与 setTabBarStyle 暗色一致）
"""
import os
from PIL import Image

SRC = os.path.join(os.path.dirname(__file__), '..', 'images', 'tab')
DST_DARK = os.path.join(os.path.dirname(__file__), '..', 'images', 'tab-dark')

LIGHT_UNSEL = (0xAA, 0xB3, 0x9F)   # AAB39F
LIGHT_SEL   = (0x4A, 0x6B, 0x3A)   # 4A6B3A
DARK_UNSEL  = (0x6B, 0x75, 0x66)   # 6B7566
DARK_SEL    = (0xA9, 0xC8, 0x8C)   # A9C88C

NAMES = ['home', 'log', 'grow', 'garden', 'me']


def glyph_alpha(im):
    """从白底图标反推每像素 alpha（0~1），保留抗锯齿边缘"""
    im = im.convert('RGB')
    px = im.load()
    w, h = im.size
    # 纯 glyph 色 = 全图最暗像素
    best, glyph = 999, (0, 0, 0)
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            lum = r + g + b
            if lum < best:
                best, glyph = lum, (r, g, b)
    # 选对比度最大的通道解 alpha
    ch = max(range(3), key=lambda i: 255 - glyph[i])
    gc = glyph[ch]
    denom = 255.0 - gc
    if denom <= 0:
        raise RuntimeError('glyph 色与背景无对比: %s' % (glyph,))
    a = Image.new('L', im.size)
    ap = a.load()
    for y in range(h):
        for x in range(w):
            v = px[x, y][ch]
            alpha = (255.0 - v) / denom
            ap[x, y] = max(0, min(255, int(round(alpha * 255))))
    return a


def write_icon(alpha, color, path):
    out = Image.new('RGBA', alpha.size, color + (0,))
    out.putalpha(alpha)
    out.save(path, 'PNG')
    print('  ->', os.path.relpath(path, os.path.join(SRC, '..', '..')), os.path.getsize(path), 'bytes')


def main():
    os.makedirs(DST_DARK, exist_ok=True)
    for name in NAMES:
        src = os.path.join(SRC, name + '.png')
        sel_src = os.path.join(SRC, name + '_on.png')
        print(name)
        a = glyph_alpha(Image.open(src))
        a_sel = glyph_alpha(Image.open(sel_src))
        # 亮色组：覆盖原文件（透明化）
        write_icon(a, LIGHT_UNSEL, src)
        write_icon(a_sel, LIGHT_SEL, sel_src)
        # 暗色组：tab-dark/
        write_icon(a, DARK_UNSEL, os.path.join(DST_DARK, name + '.png'))
        write_icon(a_sel, DARK_SEL, os.path.join(DST_DARK, name + '_on.png'))
    print('done')


if __name__ == '__main__':
    main()
