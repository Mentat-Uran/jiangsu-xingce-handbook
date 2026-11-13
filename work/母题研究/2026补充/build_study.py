"""Render the Obsidian handbook into a standalone study page and companion ZIP."""
import base64
import hashlib
import json
import re
import subprocess
from pathlib import Path
from urllib.parse import unquote
from zipfile import ZIP_DEFLATED, ZipFile

from lxml import html
from markdown_it import MarkdownIt

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
BOOK = ROOT / '江苏省考C类行测母题手册.md'
OUTPUT = ROOT / '江苏省考C类行测母题手册_独立学习版.html'
ZIP = ROOT / 'dist/江苏省考C类行测母题手册_2027备考_Obsidian.zip'
BASE = ROOT / '江苏省考c类母题爆破.html'
STATS = HERE.parent / '统计'
QID = r'20\d\d-[ABC]-(?:R-)?\d{3}'
RECALL = '混练三｜2026 回忆题与跨卷迁移'
DISPUTED = {'2026-C-114', '2026-C-125', '2026-C-009', '2026-C-010'}


def element(tag, content='', **attrs):
    node = html.Element(tag, **attrs)
    node.text = content
    return node


def body_from_markdown(source):
    source = re.sub(r'\A---\n.*?\n---\n', '', source, flags=re.S)
    source = re.sub(r'^\*\*('+QID+r')\*\*　', r'#### \1\n\n', source, flags=re.M)
    source = re.sub(r'\[\[#([^\]]+)\]\]', r'[\1](#\1)', source)
    expressions = []

    def math(match):
        expressions.append((match[1] or match[2], match[1] is not None))
        return f'ZZBOOKMATH{len(expressions)-1}ZZ'

    source = re.sub(r'\$\$([\s\S]+?)\$\$|(?<!\$)\$([^\n$]+)\$(?!\$)', math, source)
    assert '$' not in source
    md = MarkdownIt('commonmark', {'html': False}).enable('table')
    rendered = md.render(source)
    result = subprocess.run(['node', str(HERE/'convert_math.cjs'), str(HERE.parent/'output/playwright/mathjax-tex-svg.js')],
                            input=json.dumps(expressions), text=True, capture_output=True, check=True)
    formulas = json.loads(result.stdout)
    assert len(formulas) == len(expressions)
    rendered = re.sub(r'ZZBOOKMATH(\d+)ZZ', lambda match: formulas[int(match[1])], rendered)
    content = html.fragment_fromstring(rendered, create_parent='div')
    for quote in content.xpath('.//blockquote'):
        first = quote[0]
        match = re.match(r'\[!(\w+)\](-?) ([^\n]+)(?:\n(.*))?$', first.text or '', re.S)
        assert match, first.text
        kind, folded, label, rest = match.groups()
        first.text = rest or ''
        if not rest and not len(first):
            quote.remove(first)
        if folded:
            quote.tag = 'details'
            quote.set('class', 'callout '+ ('answer' if kind == 'example' else 'hint'))
            quote.insert(0, element('summary', label))
        else:
            quote.tag = 'aside'
            quote.set('class', 'method-card' if label == '方法卡' else 'study-note')
            if label != '方法卡':
                quote.insert(0, element('strong', label))
    for image in content.xpath('.//img'):
        path = unquote(image.attrib.pop('src'))
        assert path.startswith('attachments/') and (ROOT/path).is_file(), path
        image.set('data-image-path', path)
        image.set('loading', 'lazy')
        image.set('decoding', 'async')
    for table in content.xpath('.//table'):
        wrapper = element('div', **{'class': 'table-scroll', 'tabindex': '0', 'aria-label': '资料表，可横向滚动'})
        table.addprevious(wrapper)
        wrapper.append(table)
    return content


def render_book(source, legacy):
    content = body_from_markdown(source)
    legacy_chapters = json.loads(re.search(r'^const CHAPTERS=(.+);$', legacy, re.M)[1])
    legacy_cards = json.loads(re.search(r'^const FLASHCARDS=(.+);$', legacy, re.M)[1])
    chapter_ids = {row['title']: row['id'] for row in legacy_chapters}
    chapter_ids[RECALL] = 'recall-2026'
    cards = {row['topic']: row for row in legacy_cards}
    anchors = {**chapter_ids, **{title: card['id'] for title, card in cards.items()}}
    chapters, questions, views = [], [], []
    materials = {}
    section = unit = question = None
    group = None
    for node in list(content):
        title = node.text_content()
        if node.tag == 'h2':
            section_id = chapter_ids[title]
            section = element('section', id='view-'+section_id, hidden='', **{'class':'view book-chapter'})
            heading = element('h1', title)
            section.append(heading)
            section.append(element('div', **{'class':'chapter-map', 'id': 'map-'+section_id}))
            views.append(section)
            chapters.append({'id': section_id, 'title': title, 'units': [], 'questions': []})
            unit = question = None
            group = None
        elif not section is None:
            if node.tag == 'h3' and title in cards:
                card = cards[title]
                unit = element('section', id=card['id'], **{'class':'lesson-unit','data-unit':card['id']})
                unit.append(node)
                unit.append(html.fragment_fromstring(
                    f'<div class="unit-actions"><button class="quiet" data-learn="{card["id"]}">标记已学</button><button class="quiet" data-note="unit_{card["id"]}">学习笔记</button></div>'))
                section.append(unit)
                chapters[-1]['units'].append(card['id'])
                question = None
            elif node.tag in {'h3','h4'} and re.fullmatch(QID,title):
                question = element('article', id='q-'+title, **{'class':'exercise', 'data-qid':title})
                node.tag = 'h3'
                question.append(node)
                (unit if unit is not None else section).append(question)
                anchors[title] = 'q-'+title
                chapters[-1]['questions'].append(title)
                questions.append({'id':title, 'chapter':chapters[-1]['id'], 'unit':unit.get('id') if unit is not None else '',
                                  'group':group})
            elif node.tag == 'h3':
                question = None
                anchors[title] = 'sub-'+str(len(anchors))
                node.set('id', anchors[title])
                section.append(node)
            else:
                start = node.tag == 'p' and (
                    title.startswith(('材料｜','材料甲　','材料乙　')) or
                    (chapters[-1]['id']=='recall-2026' and title.startswith(('跨卷换材料与','回忆版辨析'))))
                if start:
                    question = None
                    if title.startswith('材料'):
                        group = 'material-'+str(len(materials)+1)
                        material = element('div', id=group, **{'class':'shared-material'})
                        section.append(material)
                        materials[group] = material
                    else:
                        group = None
                if question is not None and len(question) and question[-1].get('class') == 'callout answer':
                    question = None
                owner = question if question is not None else unit if unit is not None else (
                    materials[group] if group and (start or not chapters[-1]['questions'] or
                    questions[-1]['group'] != group) else section)
                owner.append(node)

    for view in views:
        for link in view.xpath('.//a[starts-with(@href,"#")]'):
            target = unquote(link.get('href')[1:])
            assert target in anchors, target
            link.set('href','#'+anchors[target])

    article_index = {node.get('data-qid'): node for view in views for node in view.xpath('.//article')}
    for q in questions:
        article = article_index[q['id']]
        answers = article.xpath('./details[contains(@class, "answer")]')
        assert len(answers)==1, q
        answer = re.search(r'^答案 ([A-D])。', answers[0][1].text_content().strip()) if len(answers[0])>1 else None
        q['answer'] = '' if q['id'] in DISPUTED else answer[1] if answer else ''
        assert q['answer'] or q['id'] in DISPUTED, q
        for listing in article.xpath('./ul[li[contains(., "下次检查")]]'):
            if all(item.text_content().strip().startswith('[ ] 复盘') for item in listing):
                article.remove(listing)
        for paragraph in article.xpath('./p'):
            if re.match(r'^20\d\d 年度 [ABC] 类', paragraph.text_content()):
                paragraph.set('class','question-source')
        for listing in article.xpath('./ul'):
            options = listing.xpath('./li')
            if len(options) > 4 and options[4].text_content().strip().startswith('[ ] 复盘'):
                option_list = element('ul')
                listing.addprevious(option_list)
                for option in options[:4]:
                    option_list.append(option)
                article.remove(listing)
                listing = option_list
                options = listing.xpath('./li')
            if len(options) == 4 and all(re.match(fr'^{letter}\.', option.text_content().strip()) for letter, option in zip('ABCD', options)):
                listing.set('class', 'written-choices')
        q['text'] = ' '.join(' '.join(node.text_content().split()) for node in article if node.tag != 'details')
    explicit = {
        '2025-C-116':['同一材料的两个出口。'],
        '2025-C-117':['同一材料的两个出口。'],
        '2025-C-111':['材料摘录。'],
        '2021-C-112':['2021-C 原卷第15页'],
        '2024-C-128':['2024-C 原卷第24页'],
        '2025-C-113':['2023 年我国汽车产量'],
        '2025-C-124':['2025-C 原卷第23页'],
        '2025-C-120':['同一材料的两个出口。', '沿用 M 市旅游题组。'],
        '2023-A-127':['2022 年调查 1,107 人'],
        '2025-C-123':['2025-C 原卷第23页'],
        '2025-C-122':['2025-C 原卷第23页'],
        '2025-C-125':['2025-C 原卷第23页'],
        '2026-C-114':['material-3'],
        '2026-C-125':['material-5'],
    }
    # Material summaries in the historical handbook sit before their worked examples.
    for q in questions:
        markers = explicit.get(q['id'], [])
        if not markers:
            continue
        if markers[0].startswith('material-'):
            q['group'] = markers[0]
            assert q['group'] in materials
            continue
        selected = []
        for marker in markers:
            found = next((p for view in views for p in view.xpath('.//p[not(ancestor::details)]')
                          if marker in p.text_content() or any(img.get('alt','').startswith(marker) for img in p.xpath('.//img'))), None)
            assert found is not None, (q['id'], marker)
            selected.append(html.tostring(found,encoding='unicode',with_tail=False))
        q['context'] = ''.join(selected)
    for chapter in chapters:
        for cid in chapter['units']:
            card = cards[next(topic for topic, item in cards.items() if item['id']==cid)]
            card['chapter'] = chapter['id']
            lesson = next(x for view in views for x in view.xpath(f'.//section[@id="{cid}"]'))
            for p in lesson.xpath('./aside[@class="method-card"]/p'):
                t = p.text_content()
                for prefix, field in [('考场首步','front'),('方法边界','back')]:
                    if t.startswith(prefix):
                        card[field] = t.removeprefix(prefix).strip()
    return views, chapters, questions, legacy_cards


def get_archive(source):
    with ZipFile(ROOT/'work/backups/2026-11-13-pre-handbook-update'/ZIP.name) as original:
        files = {name: original.read(name) for name in original.namelist()}
    files[BOOK.name] = source.encode()
    for img in re.findall(r'!\[[^\]]+\]\((attachments/[^)]+)\)', source):
        files[img] = (ROOT/img).read_bytes()
    for name in ('复核摘要.md','2026回忆版补充台账.tsv','2025补写解析索引.tsv'):
        files['统计/'+name] = (HERE/name).read_bytes()
    key = '统计/统计口径与复核.md'
    files[key] = ('# 统计版本说明\n\n'
                  '新版补充见《复核摘要》。以下为 2026-11-11 历史频率研究记录。其题数、覆盖与文件哈希对应当时的题库快照。\n\n'
                  + files[key].decode('utf-8-sig')).encode()
    key = '统计/图表溯源.tsv'
    name = '2026-C-纺织品服装出口.png'
    extra = f'{name}\t附件/页图/2026/C-回忆版/题目/page-7.jpg\t(185, 1018, 1048, 1474)\t863×456\t{hashlib.sha256(files["attachments/"+name]).hexdigest()}\n'
    files[key] = files[key].rstrip(b'\n') + b'\n' + extra.encode()
    return files


def data_script(**values):
    return '\n'.join(f'const {key} = '+json.dumps(value,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')+';'
                     for key,value in values.items())


def main():
    source = BOOK.read_text()
    views, chapters, questions, cards = render_book(source, BASE.read_text())
    archive = get_archive(source)
    assert len(questions)==len({row['id'] for row in questions})==108
    assert sum(bool(row['answer']) for row in questions)==104
    assert len(cards)==38
    stats = {name:base64.b64encode(data).decode() for name,data in archive.items()}
    replacements = {
        '/* STYLES */':(HERE/'study.css').read_text(),
        '<!-- CHAPTERS -->':'\n'.join(html.tostring(v,encoding='unicode') for v in views),
        '/* DATA */':data_script(CHAPTERS=chapters, QUESTIONS=questions, CARDS=cards, ARCHIVE=stats),
        '/* APP */':(HERE/'study.js').read_text(),
    }
    template = (HERE/'study.html').read_text()
    for mark,value in replacements.items():
        assert template.count(mark)==1
        template = template.replace(mark,value)
    stage = HERE/'output'
    stage.mkdir(exist_ok=True)
    with ZipFile(stage/ZIP.name,'w',ZIP_DEFLATED,compresslevel=8) as package:
        for name,data in archive.items():
            package.writestr(name,data)
    (stage/OUTPUT.name).write_text(template)
    print(f'{len(questions)} 题，{len(cards)} 母题，{len(archive)} 个离线文件 → {stage}')


if __name__ == '__main__':
    main()
