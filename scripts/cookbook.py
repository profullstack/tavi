"""Build the Tavi Cookbook from cookbook/Tavi-Cookbook.md.

    python3 scripts/cookbook.py --verify    run every numbered listing and compare its output
    python3 scripts/cookbook.py             write the PDF, HTML, EPUB and ZIP beside the Markdown

The Markdown is the source. The PDF is laid out here with WeasyPrint, one recipe or
exercise to a page. HTML and EPUB come from pandoc. Needs weasyprint, pandoc and the
fonts in cookbook/fonts and site/fonts. weasyprint and pdfinfo are run as commands.
"""
from pathlib import Path
import html, json, os, re, shlex, subprocess as sp, sys, zipfile

root = Path(__file__).resolve().parents[1]
book = root / 'cookbook'
source = (book / 'Tavi-Cookbook.md').read_text()
version = json.loads((root / 'package.json').read_text())['version']


def parse():
    """Split the Markdown into pages: (chapter, kicker, title, blocks)."""
    lines = source.split('\n')
    edition = next(l for l in lines if l.startswith('**Tavi'))
    chapters, pages = [], []
    chapter = page = None
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.startswith('## '):
            name = line[3:].strip()
            number = re.match(r'(\d+)\. (.*)', name)
            chapter = dict(name=number.group(2) if number else name, number=number.group(1) if number else '', count=0)
            chapters.append(chapter)
            page = None
        elif line.startswith('### ') and chapter:
            title = line[4:].strip()
            recipe = re.match(r'(\d+)\. (.*)', title)
            chapter['count'] += 1
            if recipe:
                kicker = [chapter['name'], 'Recipe ' + recipe.group(1)]
                title = recipe.group(2)
            elif chapter['name'].endswith('field guide'):
                kicker = [chapter['number'], 'Field guide', '%02d' % chapter['count']]
            else:
                kicker = [chapter['name'], '%02d' % chapter['count']]
            page = dict(chapter=chapter, kicker=kicker, title=title, blocks=[])
            pages.append(page)
        elif page is not None and re.match(r'#### Worked exercise \d+$', line):
            page = dict(chapter=chapter, kicker=[chapter['name'], line[5:]], title=page['title'], blocks=[])
            pages.append(page)
        elif page is not None and line.startswith('#### '):
            page['blocks'].append(('head', line[5:].strip()))
        elif page is not None and line.startswith('```'):
            kind, body = line[3:].strip(), []
            i += 1
            while not lines[i].startswith('```'):
                body.append(lines[i])
                i += 1
            page['blocks'].append(('code', kind, '\n'.join(body)))
        elif page is not None and line.strip():
            text = [line]
            while i + 1 < len(lines) and lines[i + 1].strip() and not lines[i + 1].startswith(('#', '```')):
                i += 1
                text.append(lines[i])
            page['blocks'].append(('text', ' '.join(text)))
        i += 1
    return edition, chapters, pages


def verify():
    """Run the command printed with each numbered listing and compare what it prints."""
    _, _, pages = parse()
    tavi, checked, failed = str(root / 'tavi'), 0, []
    for page in pages:
        blocks = page['blocks']
        for n, block in enumerate(blocks):
            if block[0] != 'head' or block[1] != 'Run in the terminal':
                continue
            command = blocks[n + 1][2]
            expected = next((b[2] for b in blocks[n + 2:n + 4] if b[0] == 'code' and b[1] == 'text'), None)
            listing = next((b[1] for b in reversed(blocks[:n]) if b[0] == 'head' and b[1].endswith('.tavi')), None)
            if expected is None or not listing or not re.match(r'\d+[ab]\.tavi$', listing) or '\n' in command.strip():
                continue
            args = shlex.split(command)
            if args[0] != 'tavi':
                continue
            # A redirected run prints plain results, the form the book shows.
            r = sp.run([tavi, *args[1:]], cwd=book / 'recipes', capture_output=True, text=True, stdin=sp.DEVNULL)
            checked += 1
            if r.returncode or r.stdout.strip() != expected.strip():
                failed.append((listing, command, (r.stdout or r.stderr).strip()[:160], expected.strip()[:160]))
    for listing, command, got, expected in failed:
        print('FAIL', listing, '|', command, '\n  got      ', got.replace('\n', ' / '), '\n  expected ', expected.replace('\n', ' / '))
    print(('FAIL' if failed else 'PASS') + ' • ' + str(checked) + ' numbered listings run with ' + sp.check_output([tavi, '--version'], text=True).strip()
          + (', ' + str(len(failed)) + ' differ' if failed else ', every output matches the book'))
    return not failed


def inline(text):
    text = html.escape(text, quote=False)
    text = re.sub(r'`([^`]+)`', r'<code>\1</code>', text)
    text = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', text)
    return re.sub(r'\[([^\]]+)\]\((https?://[^)\s]+)\)', r'<a href="\2">\1</a>', text)


CSS = '''
@font-face { font-family: "Space Grotesk"; font-weight: 700; src: url("%(display)s"); }
@font-face { font-family: "Inter"; font-weight: 100 900; src: url("%(inter)s"); }
@counter-style pad3 { system: extends decimal; pad: 3 "0"; }
@page {
  size: 540pt 720pt; margin: 62pt 38pt 56pt; background: #f6f7f1;
  @top-left { content: "Tavi   /   Cookbook"; font: 700 13pt "Space Grotesk"; color: #16261f; white-space: pre; vertical-align: bottom; padding-bottom: 9pt; border-bottom: .6pt solid #c9d2c6; }
  @top-right { content: counter(page, pad3) " / " counter(pages, pad3); font: 7.5pt "DejaVu Sans Mono", "Liberation Mono", monospace; color: #33463a; vertical-align: bottom; padding-bottom: 10pt; border-bottom: .6pt solid #c9d2c6; }
  @bottom-left { content: "TAVI   /   %(version)s"; font: 6.5pt "DejaVu Sans Mono", "Liberation Mono", monospace; letter-spacing: .08em; color: #33463a; white-space: pre; vertical-align: top; padding-top: 9pt; border-top: .6pt solid #c9d2c6; }
  @bottom-right { content: "TAVI.PIT.WORLD/DOCS"; font: 6.5pt "DejaVu Sans Mono", "Liberation Mono", monospace; letter-spacing: .08em; color: #33463a; vertical-align: top; padding-top: 9pt; border-top: .6pt solid #c9d2c6; }
}
@page cover { margin: 0; background: #16261f; @top-left { content: none; border: 0 } @top-right { content: none; border: 0 } @bottom-left { content: none; border: 0 } @bottom-right { content: none; border: 0 } }
* { box-sizing: border-box; }
body { margin: 0; font: 11.3pt/1.5 "Inter", sans-serif; color: #1b2a22; }
section { break-before: page; }
.kicker { font: 7pt "DejaVu Sans Mono", "Liberation Mono", monospace; letter-spacing: .09em; text-transform: uppercase; color: #33463a; margin: 0 0 12pt; white-space: pre; }
.kicker::before { content: ""; display: inline-block; width: 5.5pt; height: 5.5pt; border-radius: 50%%; background: #3c6a48; margin-right: 7pt; }
h1 { font: 700 27pt/1.12 "Space Grotesk"; letter-spacing: -.02em; color: #16261f; margin: 0 0 12pt; }
h2 { font: 700 9.6pt "Inter"; color: #3c6a48; margin: 15pt 0 6pt; break-after: avoid; }
p { margin: 0 0 9pt; orphans: 2; widows: 2; }
a { color: #2f5a3c; text-decoration: none; }
p.ref { font-size: 9pt; margin-top: 12pt; }
code { font: 9.6pt "DejaVu Sans Mono", "Liberation Mono", monospace; }
pre { font: 9.3pt/1.45 "DejaVu Sans Mono", "Liberation Mono", monospace; margin: 0 0 11pt; padding: 10pt 13pt; border-radius: 7pt; white-space: pre-wrap; overflow-wrap: anywhere; break-inside: avoid; }
pre.tavi { background: #16261f; color: #dcfa8c; }
pre.sh { background: #e6ebe2; color: #1b2a22; }
pre.text { background: #dff5ae; color: #1b2a22; }
pre.long { font-size: 7.6pt; }
section.dense { font-size: 10.2pt; line-height: 1.42; } section.dense h1 { font-size: 24pt; margin-bottom: 9pt; } section.dense pre { font-size: 8.3pt; padding: 8pt 12pt; margin-bottom: 8pt; } section.dense h2 { margin: 10pt 0 5pt; } section.dense p { margin-bottom: 7pt; }
section.denser { font-size: 9.4pt; line-height: 1.38; } section.denser h1 { font-size: 22pt; margin-bottom: 8pt; } section.denser pre { font-size: 7.6pt; padding: 7pt 11pt; margin-bottom: 7pt; } section.denser h2 { margin: 8pt 0 4pt; } section.denser p { margin-bottom: 6pt; }
.cover { page: cover; break-before: auto; height: 720pt; padding: 34pt 38pt; color: #f1f5ea; position: relative; }
.cover .top { font: 7pt "DejaVu Sans Mono", "Liberation Mono", monospace; letter-spacing: .06em; color: #b9c7b4; white-space: pre; }
.cover h1 { font: 700 62pt/1 "Space Grotesk"; color: #f6f7f1; margin: 66pt 0 0; letter-spacing: -.025em; }
.cover h1 span { color: #dcfa8c; display: block; }
.cover .sub { font-size: 13.5pt; margin: 30pt 0 0; color: #e7eddf; }
.keys { margin: 54pt 0 0; width: 330pt; display: grid; gap: 5pt; }
.keys div { display: flex; gap: 5pt; justify-content: center; }
.keys i { display: block; width: 19pt; height: 16pt; border-radius: 3pt; background: #dcfa8c; }
.keys i.dim { background: #4d7458; }
.cover .line { position: absolute; left: 38pt; right: 38pt; bottom: 96pt; font: 8pt "DejaVu Sans Mono", "Liberation Mono", monospace; color: #e7eddf; white-space: pre; }
.cover .foot { position: absolute; left: 38pt; right: 38pt; bottom: 34pt; padding-top: 12pt; border-top: .6pt solid #3d5446; font: 7pt "DejaVu Sans Mono", "Liberation Mono", monospace; letter-spacing: .08em; color: #dcfa8c; display: flex; justify-content: space-between; }
table { width: 100%%; border-collapse: collapse; }
td { padding: 6.2pt 4pt; border-bottom: .6pt solid #d5dcd1; font-size: 10.5pt; }
td.n, td.p { font: 7.5pt "DejaVu Sans Mono", "Liberation Mono", monospace; color: #3c6a48; width: 30pt; }
td.p { text-align: right; }
td.t a { color: #16261f; font-weight: 700; }
td.p a::after { content: target-counter(attr(href), page, pad3); color: #3c6a48; }
'''


def document(edition, chapters, pages, tight={}):
    words = re.sub(r'\*', '', edition).split(' · ')
    out = ['<!doctype html><html lang="en"><head><meta charset="utf-8"><title>The Tavi Cookbook • ' + html.escape(words[2]) + '</title><meta name="author" content="Tavi">'
           '<style>' + CSS % dict(display=(root / 'site/fonts/display.ttf').as_uri(), inter=(book / 'fonts/Inter.ttf').as_uri(), version=version) + '</style></head><body>']
    rows = []
    pattern = [10, 11, 12, 13, 12, 11, 10, 8]
    for r, count in enumerate(pattern):
        rows.append('<div>' + ''.join('<i' + (' class="dim"' if (r * 7 + c * 5) % 4 == 0 else '') + '></i>' for c in range(count)) + '</div>')
    out.append('<div class="cover"><div class="top">Tavi   /   Language preview ' + version + '</div><h1>The Tavi <span>Cookbook</span></h1><p class="sub">' + html.escape(words[2]) +
               '</p><div class="keys">' + ''.join(rows) + '</div><div class="line">Native apps   /   WebAssembly   /   Live tools</div>'
               '<div class="foot"><span>' + html.escape(words[1].upper()) + '</span><span>TAVI ' + version + '</span></div></div>')
    first = {}
    for n, page in enumerate(pages):
        first.setdefault(id(page['chapter']), n)
    out.append('<section><p class="kicker">A map of the book</p><h1>Contents</h1><table>')
    for chapter in chapters:
        if id(chapter) not in first:
            continue
        anchor = '#p%d' % first[id(chapter)]
        out.append('<tr><td class="n">' + chapter['number'] + '</td><td class="t"><a href="' + anchor + '">' + html.escape(chapter['name']) + '</a></td><td class="p"><a href="' + anchor + '"></a></td></tr>')
    out.append('</table></section>')
    for n, page in enumerate(pages):
        out.append('<section id="p%d"' % n + (' class="' + tight[n] + '"' if n in tight else '') + '><p class="kicker">' + html.escape('   /   '.join(page['kicker'])) + '</p><h1>' + html.escape(page['title']) + '</h1>')
        for block in page['blocks']:
            if block[0] == 'head':
                out.append('<h2>' + inline(block[1]) + '</h2>')
            elif block[0] == 'code':
                kind = block[1] if block[1] in ('tavi', 'sh', 'text') else 'sh'
                long = ' long' if max(map(len, block[2].split('\n'))) > 78 else ''
                out.append('<pre class="' + kind + long + '">' + html.escape(block[2]) + '</pre>')
            else:
                reference = re.fullmatch(r'\[[^\]]+\]\(https?://[^)]+\)', block[1])
                out.append('<p' + (' class="ref"' if reference else '') + '>' + inline(block[1]) + '</p>')
        out.append('</section>')
    out.append('</body></html>')
    return '\n'.join(out)


def build():
    edition, chapters, pages = parse()
    subtitle = re.sub(r'\*', '', edition).split(' · ')[2]
    page_source = root / 'out/cookbook.html'
    page_source.parent.mkdir(exist_ok=True)
    # One section to a page, as in every edition. A section that runs over is set tighter and laid out again.
    tight = {}
    for _ in range(3):
        page_source.write_text(document(edition, chapters, pages, tight))
        sp.run(['weasyprint', str(page_source), str(book / 'Tavi-Cookbook.pdf')], check=True, stderr=sp.DEVNULL)
        text = sp.check_output(['pdftotext', '-layout', str(book / 'Tavi-Cookbook.pdf'), '-'], text=True).split('\f')[2:-1]
        section, over = -1, set()
        for sheet in text:
            body = [l.strip() for l in sheet.split('\n') if l.strip() and not l.strip().startswith('Tavi') and 'TAVI' not in l]
            if body and re.search(r'[A-Z]{3,}.*\s/\s', body[0]):
                section += 1
            else:
                over.add(section)
        if not over:
            break
        for n in over:
            tight[n] = 'denser' if n in tight else 'dense'
    count = int(re.search(r'Pages:\s+(\d+)', sp.check_output(['pdfinfo', str(book / 'Tavi-Cookbook.pdf')], text=True)).group(1))
    # The pandoc shim on a mise machine wants a version named. Any pandoc 3 does.
    os.environ.setdefault('MISE_PANDOC_VERSION', '3.11')
    common = ['pandoc', str(book / 'Tavi-Cookbook.md'), '--from', 'markdown-yaml_metadata_block', '--metadata', 'title=The Tavi Cookbook', '--metadata', 'author=Tavi', '--metadata', 'lang=en-US']
    sp.run([*common, '--standalone', '--to', 'html5', '-o', str(book / 'Tavi-Cookbook.html')], check=True)
    sp.run([*common, '--to', 'epub3', '--toc', '--toc-depth=3', '--epub-cover-image', str(root / 'site/cover.png'), '-o', str(book / 'Tavi-Cookbook.epub')], check=True)
    with zipfile.ZipFile(book / 'Tavi-Cookbook.zip', 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name in ['Tavi-Cookbook.pdf', 'Tavi-Cookbook.md', 'Tavi-Cookbook.epub', 'Tavi-Cookbook.html']:
            z.write(book / name, name)
        for folder in ['recipes', 'house', 'forms', 'charts']:
            for file in sorted((book / folder).iterdir()):
                z.write(file, folder + '/' + file.name)
    print('Built ' + str(count) + ' pages, ' + str(len(pages)) + ' sections, ' + subtitle)
    return count


if __name__ == '__main__':
    os.chdir(root)
    if '--verify' in sys.argv:
        sys.exit(0 if verify() else 1)
    build()
