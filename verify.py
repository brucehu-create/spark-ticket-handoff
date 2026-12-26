"""Read-only verification of one ShiftProof delivery. Requires Python 3.11+."""
import argparse
import codecs
import csv
import hashlib
from html.parser import HTMLParser
import io
import json
import math
from pathlib import Path
import re
import sys

APP = Path(__file__).resolve().parent
EXAMPLE = APP / 'example'
PINS = {
    'model': 'XHToken/Spark-X2.6-1.7B-GGUF',
    'revision': '547ea7e236a6021ff027eab8e393f1bc38b6de81',
    'harness': '241b2d51e9c5c8c6a12287e90ab6e1eddf0f18a6',
}
IDS = {f'Q-{number:02d}' for number in range(1, 7)}
LEVELS = ('P1', 'P2', 'P3', 'HOLD')
HEADER = 'id,time,scope,text,category,priority,quote,action,reason,review'.split(',')


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def indexed(rows, source):
    tickets = {row['id']: row for row in rows}
    require(len(rows) == 6 and tickets.keys() == IDS, f'{source} has missing or duplicate IDs')
    return tickets


def check_csv(payload, gate):
    require(gate['tool'] == 'artifact' and 'handoff.csv is empty.' in gate['rejected'],
            'Missing Harness empty-file rejection')
    require(gate['published'] == [{'path': 'handoff.csv', 'size': len(payload)}],
            'Harness receipt does not match file name and size')
    digest = hashlib.sha256(payload).hexdigest()
    require(digest == gate['sha256'], 'CSV SHA-256 mismatch')
    require(payload.startswith(codecs.BOM_UTF8), 'Missing UTF-8 BOM')
    text = payload.decode('utf-8-sig')
    records = list(csv.reader(io.StringIO(text, newline=''), strict=True))
    require(len(records) == 7 and records[0] == HEADER, 'Unexpected CSV header or row count')
    require(all(len(record) == len(HEADER) for record in records), 'Unexpected CSV column count')
    # A CSV parser alone silently accepts unquoted fields.
    canonical = io.StringIO(newline='')
    newline = '\r\n' if '\r\n' in text else '\n'
    csv.writer(canonical, quoting=csv.QUOTE_ALL, lineterminator=newline).writerows(records)
    require(text in (canonical.getvalue(), canonical.getvalue().removesuffix(newline)),
            'Expected quoted CSV fields throughout')
    return indexed([dict(zip(HEADER, row)) for row in records[1:]], 'CSV')


def check_row(ticket, original, row, reference, delivered):
    require(all(row[key] == original[key] for key in ('time', 'scope', 'text')),
            f'{ticket} source changed')
    require(all(delivered[key] == row[key] for key in HEADER[:-1])
            and delivered['review'] == '待复核', f'{ticket} delivery differs from trace or is signed')
    require(row['priority'] in LEVELS and row['action'].strip() and row['category'].strip(),
            f'{ticket} missing disposition')
    require(row['expected'] == reference['priority']
            and row['match'] is (row['priority'] == reference['priority']),
            f'{ticket} reference or comparison changed')
    require(type(row['ms']) in (int, float) and math.isfinite(row['ms']) and row['ms'] > 0
            and row['finish'] and row['raw'].strip(), f'{ticket} incomplete inference record')
    # Keep malformed responses in the denominator. A malformed answer must never dispatch.
    try:
        prediction = json.loads(row['raw'])
    except json.JSONDecodeError:
        prediction = {}
    if not isinstance(prediction, dict):
        prediction = {}
    valid = all(isinstance(prediction.get(key), str) and prediction[key].strip()
                for key in ('category', 'priority', 'quote', 'action'))
    grounded = valid and prediction['priority'] in LEVELS and prediction['quote'] in original['text']
    if row['quote']:
        require(row['quote'] in original['text'] and row['quote'] == prediction.get('quote'),
                f'{ticket} unsupported evidence')
    if not grounded or original['scope'] == '未知':
        require(row['priority'] == 'HOLD', f'{ticket} unsafe release')
    if row['priority'] != 'HOLD':
        require(row['quote'] and row['finish'] == 'stop' and all(row[field] == prediction.get(field) for field in ('priority','action','category')),
                f'{ticket} missing evidence or priority override')
    if ticket == 'Q-04':
        require(row['action'] == '追问功能、影响人数和报错截图', 'Q-04 must ask for missing details')
    return prediction


class Viewer(HTMLParser):
    """Check the static shell and embedded JSON without executing any JavaScript."""

    def __init__(self):
        super().__init__()
        self.snapshots = []
        self.run_labels = []
        self.app_count = 0
        self.links = []
        self.csp = False
        self.capture = None

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        element = attributes.get('id')
        if tag == 'meta' and attributes.get('http-equiv', '').lower() == 'content-security-policy':
            directives = [part.split() for part in attributes.get('content', '').split(';')]
            self.csp |= ['default-src', "'none'"] in directives
            for rule in directives:
                if rule and (rule[0].endswith('-src') or rule[0] in ('base-uri', 'form-action')):
                    require(all(value in ("'none'", "'unsafe-inline'", 'data:', 'blob:')
                                or re.fullmatch(r"'sha(?:256|384|512)-[A-Za-z0-9+/=]+'", value)
                                for value in rule[1:]), 'Viewer policy allows remote resources')
        if tag == 'a' and 'href' in attributes:
            self.links.append(attributes['href'])
        for name, value in attrs:
            if name in ('href', 'src', 'srcset', 'action', 'formaction', 'poster', 'xlink:href'):
                require(value and (value.startswith('#') or
                        (tag == 'img' and name == 'src' and value.startswith('data:image/'))),
                        'Viewer has a non-local link or resource')
        if element == 'app':
            self.app_count += 1
        if element == 'snapshot':
            require(tag == 'script' and attributes.get('type') == 'application/json',
                    'Invalid viewer snapshot element')
            self.snapshots.append('')
            self.capture = (tag, self.snapshots)
        if element == 'run':
            self.run_labels.append('')
            self.capture = (tag, self.run_labels)

    def handle_data(self, data):
        if self.capture:
            self.capture[1][-1] += data

    def handle_endtag(self, tag):
        if self.capture and self.capture[0] == tag:
            self.capture = None


def check_viewer(path, trace):
    viewer = Viewer()
    viewer.feed(path.read_text(encoding='utf-8'))
    viewer.close()
    require(viewer.csp and viewer.app_count == 1, 'Missing restrictive viewer CSP or app root')
    for link in ('#input', '#spark', '#gate', '#board', '#check'):
        require(link in viewer.links, f'Missing viewer navigation link {link}')
    require(len(viewer.run_labels) == 1 and viewer.run_labels[0].strip() == trace['run'],
            'Viewer batch mismatch')
    require(len(viewer.snapshots) == 1, 'Expected exactly one embedded viewer snapshot')
    snapshot = json.loads(viewer.snapshots[0])
    # Python considers True == 1. Comparing canonical JSON keeps those types distinct.
    require(json.dumps(snapshot, sort_keys=True) == json.dumps(trace, sort_keys=True),
            'Embedded viewer snapshot differs from trace')


def verify(folder):
    queue = indexed(read_json(EXAMPLE / 'queue.json'), 'Input')
    expected = read_json(EXAMPLE / 'expected.json')
    require(expected.keys() == IDS, 'Reference IDs changed')
    trace = read_json(folder / 'trace.json')
    require(all(trace[key] == value for key, value in PINS.items()), 'Unexpected model or Harness')
    require(trace['run'] and trace['runtime'], 'Missing run metadata')
    manifest = trace['manifest']
    for name in ('ACCEPTANCE.md', 'example/queue.json', 'example/expected.json', 'src/policy.mjs'):
        digest = hashlib.sha256((APP / name).read_bytes()).hexdigest()
        require(digest == manifest[name], f'Run input changed: {name}')
    gate = trace['gate']
    empty, repaired = gate['attempts']
    require(empty['published'] == [{'path': 'handoff.csv', 'size': 0}] and empty['continue'] is True
            and empty['correction'] == gate['rejected'], 'Missing first delivery correction')
    require(repaired['published'] == gate['published'] and repaired['correction'] is None
            and repaired['continue'] is False, 'Missing successful second delivery')
    require(all(item['args'] == {'paths': ['handoff.csv']} and item['toolName'] == 'artifact'
                for item in (empty, repaired)), 'Unexpected tool arguments')
    rows = indexed(trace['rows'], 'Trace')
    delivered = check_csv((folder / 'handoff.csv').read_bytes(), trace['gate'])
    check_viewer(folder / 'handoff.html', trace)

    raw_priority = raw_category = final_priority = 0
    for ticket, original in queue.items():
        row, reference = rows[ticket], expected[ticket]
        prediction = check_row(ticket, original, row, reference, delivered[ticket])
        raw_priority += prediction.get('priority') == reference['priority']
        raw_category += prediction.get('category') == reference['category']
        final_priority += delivered[ticket]['priority'] == reference['priority']
    print(f'Spark priority {raw_priority}/6 | Spark category {raw_category}/6 | Final priority {final_priority}/6')
    require(delivered['Q-02']['priority'] == 'P1', 'Q-02 missed outage')
    require(all(delivered[key]['priority'] != 'P1' for key in ('Q-01', 'Q-05')), 'False P1 alarm')
    require(final_priority >= 5, 'Fewer than five final priority matches')
    require(trace['checks'] and all(item['pass'] is True for item in trace['checks']),
            'Run reported missing or failed checks')
    print('PASS | 6 tickets | empty CSV rejected | artifact size and SHA-256 verified | human review pending')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run_dir', nargs='?', type=Path, default=APP / 'evidence')
    args = parser.parse_args()
    if sys.flags.optimize:
        sys.exit('FAIL | Run verification without -O or -OO')
    try:
        verify(args.run_dir)
    except (OSError, ValueError, TypeError, KeyError, AttributeError, OverflowError, csv.Error) as error:
        sys.exit(f'FAIL | {error}')
