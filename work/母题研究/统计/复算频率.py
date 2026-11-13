"""Reproduce the published frequencies with the four adjacent TSV files."""
import csv
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent


def rows(name):
    with (HERE/name).open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f, delimiter='\t'))


def main():
    questions = rows('逐题索引.tsv')
    modules = {(r['卷目'], r['模块']): r for r in rows('卷目与模块覆盖.tsv')}
    model_counts = rows('母题逐卷频率.tsv')
    summary = rows('母题汇总.tsv')
    by_paper_and_module, by_paper_and_model = defaultdict(list), defaultdict(list)
    for q in questions:
        assert q['计数'] in ('0', '1'), q
        if q['计数']=='1':
            paper = q['题号'][:-4]
            by_paper_and_module[paper,q['模块']].append(q['题号'])
            by_paper_and_model[paper,q['母题码']].append(q['题号'])
    assert len({q['题号'] for q in questions}) == len(questions)
    for row in model_counts:
        k = row['卷目'], row['模块']
        module = modules[k]
        ids = by_paper_and_model[row['卷目'],row['母题码']]
        assert module['状态'] == row['模块状态'], row
        assert len(by_paper_and_module[k]) == int(module['可纳入题']) == int(row['可纳入题']), row
        assert row['原题号'].split() == ids, row
        assert row['母题题数'] == (str(len(ids)) if int(row['可纳入题']) else ''), row
    for row in summary:
        mod, kind, code = (row[k] for k in ('模块','卷类','母题码'))
        selected = []
        for paper, module in modules:
            if module != mod or not paper.endswith(kind) or paper=='2026-A':
                continue
            if row['范围']=='同年度三卷完整模块' and not all(
                modules[(paper[:5]+c,module)]['状态']=='完整可比' for c in 'ABC'
            ):
                continue
            selected.append(paper)
        complete = [p for p in selected if modules[p,mod]['状态']=='完整可比']
        partial = [p for p in selected if modules[p,mod]['状态']=='部分可用']
        appear = [p for p in complete if by_paper_and_model[p,code]]
        assert int(row['出现卷数']) == len(appear) and int(row['完整可比卷数']) == len(complete), row
        assert row['出现卷'].split() == appear and row['完整卷'].split() == complete, row
        assert int(row['完整卷母题数']) == sum(len(by_paper_and_model[p,code]) for p in complete), row
        assert int(row['完整卷有效题数']) == sum(len(by_paper_and_module[p,mod]) for p in complete), row
        assert row['部分卷及题数'].split() == [f'{p}:{len(by_paper_and_model[p,code])}/{len(by_paper_and_module[p,mod])}' for p in partial], row
    print(f'逐题记录 {len(questions)}，纳入 {sum(int(q["计数"]) for q in questions)}，复算 {len(model_counts)} 条分卷、{len(summary)} 条汇总一致。')


if __name__ == '__main__':
    main()
