"""Stage the public portfolio and create section anchors + a lightweight fallback index.
Run from the repository root: python scripts/build_search.py --stage _site
For a branch-based preview: python scripts/build_search.py --in-place
Only Python's standard library is required.
"""
import argparse
import json
import re
import shutil
import unicodedata
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VOID = set('area base br col embed hr img input link meta param source track wbr'.split())
SKIP = {'script', 'style', 'template', 'noscript', 'nav', 'form', 'button', 'svg'}
HEADINGS = {f'h{i}' for i in range(1, 7)}


def clean(parts):
    return ' '.join(' '.join(parts).split())


def slug(text):
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-') or 'section'


class IDParser(HTMLParser):
    def __init__(self, source):
        super().__init__(); self.ids = set(); self.feed(source)
    def handle_starttag(self, tag, attrs):
        if dict(attrs).get('id'): self.ids.add(dict(attrs)['id'])


class Sections(HTMLParser):
    def __init__(self, source, path):
        super().__init__(convert_charrefs=True)
        self.source, self.path = source, path
        self.line_offsets = [0] + [m.end() for m in re.finditer('\n', source)]
        self.ids = IDParser(source).ids
        self.stack = []; self.current = None; self.heading = None
        self.sections = []; self.edits = []; self.page_title = ''
        self.feed(source); self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag not in VOID: self.stack.append((tag, a))
        if tag == 'main' and 'data-pagefind-body' not in a:
            line, col = self.getpos()
            self.edits.append((self.line_offsets[line-1]+col+len(tag)+1, ' data-pagefind-body'))
        if not any(t == 'main' for t, _ in self.stack): return
        if any(t in SKIP or 'data-pagefind-ignore' in x for t, x in self.stack): return
        if tag in HEADINGS:
            line, col = self.getpos()
            self.heading = {'tag': tag, 'id': a.get('id'), 'parts': [],
                'offset': self.line_offsets[line-1] + col + len(tag) + 1,
                'credential': any(set(x.get('class', '').split()) & {'credential-card','credential-degree'} for _,x in self.stack)}
        elif tag == 'img' and self.current and a.get('alt'):
            self.current['parts'].append(a['alt'])

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID: self.handle_endtag(tag)

    def handle_data(self, data):
        if not any(t == 'main' for t, _ in self.stack): return
        if any(t in SKIP or 'data-pagefind-ignore' in x for t,x in self.stack): return
        if self.heading is not None: self.heading['parts'].append(data)
        elif self.current is not None: self.current['parts'].append(data)

    def handle_endtag(self, tag):
        if self.heading and tag == self.heading['tag']:
            h = self.heading; self.heading = None
            title = clean(h['parts'])
            if title:
                anchor = h['id']
                if not anchor:
                    base = ('credential-' if h['credential'] else '') + slug(title)
                    anchor = base; n = 2
                    while anchor in self.ids:
                        anchor = f'{base}-{n}'; n += 1
                    self.ids.add(anchor)
                    self.edits.append((h['offset'], f' id="{anchor}"'))
                if tag == 'h1' and not self.page_title: self.page_title = title
                self.current = {'title': title, 'anchor': anchor, 'parts': [], 'credential': h['credential']}
                self.sections.append(self.current)
        for i in range(len(self.stack)-1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]; break

    def updated_html(self):
        result = self.source
        for offset, addition in sorted(self.edits, reverse=True):
            result = result[:offset] + addition + result[offset:]
        return result


def pages(root):
    return sorted(p for p in list(root.glob('*.html')) + list((root/'projects').rglob('*.html'))
                  if p.name != '404.html' and not any(part.startswith('.') for part in p.relative_to(root).parts))


def build_index(root):
    entries = []; total = 0
    for file in pages(root):
        rel = file.relative_to(root).as_posix()
        source = file.read_text(encoding='utf-8')
        parsed = Sections(source, rel)
        updated = parsed.updated_html()
        if updated != source: file.write_text(updated, encoding='utf-8')
        url = rel[:-len('index.html')] if rel.endswith('index.html') else rel
        category = ('Project' if rel.startswith('projects/') else 'Project listing' if rel=='portfolio.html'
                    else 'Expertise' if rel=='about.html' else 'Page')
        for section in parsed.sections:
            entries.append({'title':section['title'], 'page':parsed.page_title or rel,
                'url':url+'#'+section['anchor'], 'type':'Credential' if section['credential'] else category,
                'text':clean(section['parts'])})
        total += 1
    output = root/'assets/js/search-index.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(entries, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'Indexed {total} HTML pages and {len(entries)} sections for fallback search.')
    if not entries: raise SystemExit('No searchable content found.')


def stage(destination):
    if destination == ROOT or ROOT in destination.parents and destination.name in ('assets','projects','scripts'):
        raise SystemExit('Choose a separate build output folder, e.g. _site.')
    if destination.exists():
        # Only replace a directory created by this script, or an empty directory.
        if any(destination.iterdir()) and not (destination/'.portfolio-build').is_file():
            raise SystemExit(f'Refusing to overwrite non-build folder: {destination}')
        shutil.rmtree(destination)
    destination.mkdir(parents=True)
    (destination/'.portfolio-build').touch()
    for p in ROOT.glob('*.html'):
        shutil.copy2(p, destination/p.name)
    for name in ('.nojekyll','CNAME','robots.txt','sitemap.xml','README.md'):
        if (ROOT/name).is_file(): shutil.copy2(ROOT/name, destination/name)
    for name in ('assets','projects'):
        shutil.copytree(ROOT/name, destination/name, ignore=shutil.ignore_patterns('.git','__pycache__','.DS_Store'))
    # The 404 remains a public page but is excluded from Pagefind with data-pagefind-ignore.
    build_index(destination)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument('--stage', type=Path); group.add_argument('--in-place', action='store_true')
    args = parser.parse_args()
    if args.in_place: build_index(ROOT)
    else: stage(args.stage.resolve())
