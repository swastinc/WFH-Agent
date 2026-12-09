from datetime import datetime, timezone
from zoneinfo import ZoneInfo

def stamp(value):
    try:
        return datetime.fromisoformat(value.replace('Z', '+00:00')).timestamp()
    except (ValueError, TypeError, AttributeError):
        return float('nan')

def presence_spans(records, timezone_name, now=None):
    now = now if now is not None else datetime.now(timezone.utc).timestamp()
    local = datetime.fromtimestamp(now, ZoneInfo(timezone_name))
    start = local.replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
    points = sorted([dict(r, time=stamp(r['observedAt'])) for r in records if stamp(r['observedAt']) <= now], key=lambda r:r['time'])
    current = [p for p in points if p['time'] >= start]
    away = lambda p: p in ('Away', 'BeRightBack')
    inactive = lambda p: 'Away' if away(p) else 'Offline' if p == 'Offline' else None
    result = dict(date=local.date().isoformat(), timezone=timezone_name, availableSeconds=0, awaySeconds=0, otherSeconds=0, untrackedSeconds=0, intervals=0, firstObservedAt=current[0]['observedAt'] if current else None, lastObservedAt=current[-1]['observedAt'] if current else None, awayCount=0, currentInactiveSeconds=0, currentInactiveStatus=inactive(current[-1].get('presence')) if current else None)
    for prev, nxt in zip(points, points[1:]):
        gap = nxt['time']-prev['time']
        if nxt['time'] >= start and 0 < gap <= 300 and prev.get('presence') not in (None, '', 'PresenceUnknown') and not away(prev.get('presence')) and away(nxt.get('presence')):
            result['awayCount'] += 1
        seconds = max(0, nxt['time']-max(prev['time'], start))
        if not seconds: continue
        if gap > 300 or prev.get('presence') in (None, '', 'PresenceUnknown'):
            result['untrackedSeconds'] += seconds
            continue
        result['intervals'] += 1
        field = 'availableSeconds' if prev['presence']=='Available' else 'awaySeconds' if away(prev['presence']) else 'otherSeconds'
        result[field] += seconds
    if result['currentInactiveStatus'] and now-current[-1]['time'] <= 300:
        beginning = points[-1]['time']
        for i in range(len(points)-2, -1, -1):
            if inactive(points[i].get('presence')) != result['currentInactiveStatus'] or points[i+1]['time']-points[i]['time'] > 300: break
            beginning = points[i]['time']
        result['currentInactiveSeconds'] = max(0, points[-1]['time']-max(beginning, start))
    return result
