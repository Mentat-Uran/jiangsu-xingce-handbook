"""Index the current additions while keeping the historical frequency sample fixed."""
import csv
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
BANK = ROOT / '题库'
HEADING = re.compile(r'^#{2,3} (2026-[ABC]-(?:(?:R|SUP)-)?\d{3}) \|.*$', re.M)
C = {
    1: ('K1', '锁定“发展生产力”的行动主体与任务', '缺引语'),
    2: ('K1', '核对国家战略名称及落实措施', '缺战略名称'),
    3: ('K1', '逐项找指标、时点与比较范围', '缺指标和时点'),
    4: ('K1', '锁定纪念活动与题设语境', '缺材料及引语'),
    5: ('K1', '核对主体、措施与适用范围', '入练习'),
    6: ('K1', '对照修订前后条款', '留题库，需条文版本核对'),
    7: ('K1', '将具体事迹与素养逐项对应', '事迹摘要化'),
    8: ('R10', '核对人物与技艺传授动作', '定义文字有缺误'),
    9: ('R10', '分查书面约定和权利义务绑定', '辨析，C项约定形式未明'),
    10: ('R10', '查经营模式及对象边界', '辨析，B与C都可能符合宽泛定义'),
    111: ('D1', '用季度末累计量依次作差', '入练习'),
    112: ('D3', '以1—6月累计为分母，分离下半年量', '入练习'),
    113: ('D7', '差出每月量并与下半年月均比较', '入练习，B133答案冲突'),
    114: ('D7', '先写单月增速的基期和平均口径', '辨析，B134答案和口径冲突'),
    115: ('D8', '检查12月与11月各自的环比增量', '入练习，B135措辞与答案不同'),
    116: ('D2', '全年量除以12个月', '入练习，自主推导，B121选项异文'),
    117: ('D1', '先用同方向求两期差额', '入练习，自主推导'),
    118: ('D4', '比较起点与增长因子，判断达到门槛所需期数', '入练习，自主推导'),
    119: ('D7', '按两个年份分别排名，核对同位次', '复算D，4项'),
    120: ('D8', '用超亿元总数减十亿元以上数作下界', '复算A，至少年产值在区间内963家'),
    121: ('D5', '现期乘增长率再除增长因子', '入练习，自主推导'),
    122: ('D3', '找服装出口极值，以较小值为基期', '入练习，自主推导'),
    123: ('D1', '按季度合计，1—2月合计只加一次', '入练习，自主推导'),
    124: ('D7', '比较相邻月份同比升降以判两年环比强弱', '入练习，自主推导'),
    125: ('D8', '核对正反问法、平均定义与比重比较对象', '辨析，题面无唯一选项'),
    126: ('D3', '还原两期轿车量后计算相对增长', '复算B，增长约56.3%'),
    127: ('D3', '取整季度量，用一季度作基期', '入练习'),
    128: ('D3', '各年用自己的上年作分母', '复算B，约208%'),
    129: ('D1', '累计总量乘累计占比后再差分', '入练习，自主推导，答案PDF未见本题'),
    130: ('D8', '从两年累计量分别差出单月同比', '入练习，使用足精度中间值'),
}
TRANSFER = {
    '2026-A-R-119': ('D2', '用总量除以单位产出用水量，校验量纲', '入练习'),
    '2026-B-054': ('Q1', '用前项分子与分母验证双递推', '入练习，题干见同卷答案PDF第1页'),
    '2026-B-058': ('Q11', '先算每个展区不达门槛的总容量，再验证下界可达', '入练习'),
    '2026-B-121': ('D2', '全年量除以12个月', '选项异文，见C116'),
    '2026-B-131': ('D1', '用季度末累计量作差', '同材料，见C111'),
    '2026-B-132': ('D3', '以上半年为基期，分离下半年量', '同材料，见C112'),
    '2026-B-133': ('D7', '差出每月量并与月均比较', '答案冲突，见C113'),
    '2026-B-134': ('D7', '先明确月均增速口径', '答案和口径冲突，见C114'),
    '2026-B-135': ('D8', '比单月的环比增量，核对选项的区间措辞', '题面与答案有异，见C115'),
}
ADDED_2025 = {
    'A': [57, 59, 60, 61, 63, 65, 86, 116, 117, 118, 119, 120],
    'B': [54, 55, 57, 59, 60, 61, 62, 67, *range(117, 126)],
    'C': [54, 59, 63, 65, *range(114, 121)],
}
C_2025 = {
    54: ('Q1', '相邻差连续减半，另验半倍加一', '新增练习'),
    59: ('Q9', '取恰好可见时的视线并构造相似三角形', '历史混练同母题回查'),
    63: ('Q10', '先用恢复初始浓度条件消去原液量', '已有混练'),
    65: ('Q9', '以底面中心至最远顶点定最小半径', '页图可核，选项文字层缺失'),
    114: ('D7', '用统一起点与各区间跨度求年均增量', '历史方法卡交叉回查'),
    115: ('D8', '逐项核时间、增长倍数和数量范围', '历史方法卡交叉回查'),
    116: ('D5', '先还原增长量，精算核选项', '已有例题'),
    117: ('D5', '分项和总量各求增量后相除', '已有例题'),
    118: ('D2', '由部分量和比重反推整体', '新增练习'),
    119: ('D6', '按两期比重差求百分点', '已有例题'),
    120: ('D8', '先查过夜游客与景区游客的交叉口径', '已有例题'),
}


def write_tsv(name, header, rows):
    with (HERE / name).open('w', encoding='utf-8-sig', newline='') as output:
        writer = csv.writer(output, delimiter='\t', lineterminator='\n')
        writer.writerow(header)
        writer.writerows(rows)


def main():
    rows = []
    for file in ('2026-A-回忆版.md', '2026-B.md', '2026-C.md'):
        path = BANK / '2026' / file
        content = path.read_text()
        headings = list(HEADING.finditer(content))
        for index, match in enumerate(headings):
            qid = match[1]
            block = content[match.end():headings[index+1].start() if index+1 < len(headings) else len(content)]
            block = re.split(r'^## (?:原卷页图索引|逐题核对结果|来源页图与核验说明|资料分析材料)', block, maxsplit=1, flags=re.M)[0]
            code, first, status = C[int(qid[-3:])] if qid.startswith('2026-C-') else TRANSFER.get(qid, ('', '', '已建索引，未纳入本轮逐题母题归类'))
            explicit = re.search(r'^\*\*模块：\*\* (.+)$', block, re.M)
            num = int(qid[-3:])
            if explicit:
                module = explicit[1]
            elif qid.startswith('2026-B-'):
                module = '数量关系' if num < 71 else '资料分析'
            elif qid.startswith('2026-C-'):
                module = '资料分析' if num >= 111 else '定义判断' if num >= 8 else '常识判断'
            else:
                module = '附加收集题'
            rows.append((qid, '2025-12-07', '考生回忆版附加题' if '-SUP-' in qid else '考生回忆版',
                         module, code, first, status, f'{path.relative_to(ROOT)}:{content.count(chr(10), 0, match.start())+1}',
                         '不进入历史频率'))
    assert len(rows) == len({row[0] for row in rows}) == 212
    write_tsv('2026回忆版补充台账.tsv', ('题号','实际笔试','版本','来源模块','母题码','首步','核查状态','题库定位','统计口径'), rows)
    rows = []
    for kind, nums in ADDED_2025.items():
        path = BANK / '2025' / f'2025-{kind}.md'
        content = path.read_text()
        for num in nums:
            qid = f'2025-{kind}-{num:03}'
            match = re.search(fr'^### {qid} \|', content, re.M)
            assert match, qid
            block = content[match.end():].split('\n### ', 1)[0]
            assert '**自主解析：**' in block, qid
            code, first, status = C_2025.get(num, ('', '', 'A/B解析补写来源索引')) if kind == 'C' else ('', '', 'A/B解析补写来源索引')
            rows.append((qid, code, first, status, f'{path.relative_to(ROOT)}:{content.count(chr(10), 0, match.start())+1}'))
    assert len(rows) == 40
    write_tsv('2025补写解析索引.tsv', ('题号','母题码','首步','收录状态','题库定位'), rows)


if __name__ == '__main__':
    main()
