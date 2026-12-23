#!/usr/bin/env python3
"""Build the voice-call identity-context store from verified Learning Center
profiles + synced private relationship capsules. Output contains no phone
numbers and only profile_id -> bounded context text."""
import argparse
import grp
import json
import os
import shutil
import sqlite3
import time
from pathlib import Path

DEFAULT_HUB_DB = '/var/lib/voice-call/hub.sqlite'
DEFAULT_CAPSULES = '/var/lib/voice-call/relationship-capsules.json'
DEFAULT_OUT = '/var/lib/voice-call/identity-context.json'
MAX_CONTEXT = 1800


def clean(value, limit=400):
    text = str(value or '').replace('\x00', ' ').strip()
    return ' '.join(text.split())[:limit]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--hub-db', default=DEFAULT_HUB_DB)
    parser.add_argument('--capsules', default=DEFAULT_CAPSULES)
    parser.add_argument('--out', default=DEFAULT_OUT)
    parser.add_argument('--superadmin-id', default='owner_demo')
    parser.add_argument('--reader-id', default='reader_demo')
    args = parser.parse_args()
    if not os.path.exists(args.hub_db):
        raise SystemExit('hub db not found')
    hub = sqlite3.connect(f'file:{args.hub_db}?mode=ro', uri=True)
    hub.row_factory = sqlite3.Row
    capsules = {'people': []}
    if os.path.exists(args.capsules):
        try:
            capsules = json.loads(Path(args.capsules).read_text(encoding='utf-8'))
        except Exception:
            capsules = {'people': []}
    by_external = {}
    by_identifier = {}
    for person in capsules.get('people') or []:
        cap = person.get('capsule') or {}
        entry = {'capsule': cap}
        for ext in person.get('external_ids') or []:
            key = clean(ext, 100).lower()
            if key:
                by_external[key] = entry
        for ident in person.get('identifiers') or []:
            key = clean(ident, 100).lower()
            if len(key) >= 4:
                by_identifier.setdefault(key, []).append(entry)

    profiles = hub.execute("SELECT id, name FROM profiles").fetchall()
    memberships = {row['profile_id']: row['tier'] for row in hub.execute("SELECT profile_id, tier FROM learning_memberships").fetchall()}
    identities = {}
    for row in hub.execute("""
        SELECT profile_id, external_id, link_source FROM member_identities
        WHERE channel = 'wechat' AND profile_id IS NOT NULL
    """).fetchall():
        identities.setdefault(row['profile_id'], []).append(row)
    claims = {}
    for row in hub.execute("SELECT profile_id, external_id FROM member_wechat_claims").fetchall():
        claims.setdefault(row['profile_id'], []).append(row['external_id'])
    memories = {}
    for row in hub.execute("""
        SELECT profile_id, title, text FROM ai_course_chat_memories
        WHERE enabled = 1 ORDER BY updated_at DESC
    """).fetchall():
        memories.setdefault(row['profile_id'], []).append((row['title'], row['text']))
    notes = {}
    for row in hub.execute("""
        SELECT profile_id, chapter_title, note_text, kind FROM ai_course_notes
        ORDER BY updated_at DESC
    """).fetchall():
        notes.setdefault(row['profile_id'], []).append(row)
    digests = {}
    for row in hub.execute("""
        SELECT profile_id, summary FROM ai_course_companion_digests
        ORDER BY created_at DESC
    """).fetchall():
        digests.setdefault(row['profile_id'], []).append(row['summary'])

    def build_capsule_text(cap):
        lines = []
        if cap.get('summary'):
            lines.append('关系摘要：' + clean(cap['summary'], 260))
        if cap.get('tone'):
            lines.append('沟通语气：' + clean(cap['tone'], 120))
        if cap.get('topics'):
            lines.append('常聊主题：' + '、'.join(clean(x, 40) for x in cap['topics'][:6]))
        if cap.get('openLoops'):
            lines.append('未完事项：' + '；'.join(clean(x, 60) for x in cap['openLoops'][:4]))
        if cap.get('facts'):
            lines.append('可靠事实：' + '；'.join(clean(x, 100) for x in cap['facts'][:6]))
        return '\n'.join(lines)[:900]

    def match_capsule(profile_id, ext_ids):
        direct = []
        for ext in ext_ids:
            key = clean(ext, 100).lower()
            entry = by_external.get(key)
            if entry and entry not in direct:
                direct.append(entry)
        if direct:
            return direct[0]['capsule']
        matches = []
        for ext in ext_ids:
            key = clean(ext, 100).lower()
            for entry in by_identifier.get(key, []):
                if entry not in matches:
                    matches.append(entry)
        if len(matches) == 1:
            return matches[0]['capsule']
        return None

    output_profiles = {}
    with_learning = 0
    with_memory = 0
    for profile in profiles:
        pid = profile['id']
        name = clean(profile['name'], 60)
        tier = memberships.get(pid)
        lines = []
        if tier:
            lines.append('学习身份：' + ('付费学员' if tier == 'paid' else '免费学员'))
            with_learning += 1
        learn_lines = []
        for title, text in (memories.get(pid) or [])[:2]:
            value = clean(text, 220)
            if value:
                learn_lines.append('记忆·' + (clean(title, 30) or '学习记录') + '：' + value)
        for note in (notes.get(pid) or [])[:3]:
            value = clean(note['note_text'], 160)
            if value:
                chapter = clean(note['chapter_title'], 40)
                learn_lines.append('笔记' + (('·' + chapter) if chapter else '') + '：' + value)
        for summary in (digests.get(pid) or [])[:1]:
            value = clean(summary, 180)
            if value:
                learn_lines.append('近期学习摘要：' + value)
        if learn_lines:
            lines.append('学习中心记录：\n' + '\n'.join('- ' + item for item in learn_lines))
        confirmed_ids = []
        for row in identities.get(pid) or []:
            if row['link_source']:
                confirmed_ids.append(row['external_id'])
        ext_ids = list(confirmed_ids)
        for ext in claims.get(pid) or []:
            ext_ids.append(ext)
        sender_id = ''
        if args.superadmin_id and args.superadmin_id in confirmed_ids:
            sender_id = args.superadmin_id
        elif args.reader_id and args.reader_id in confirmed_ids:
            sender_id = args.reader_id
        elif confirmed_ids:
            sender_id = confirmed_ids[0]
        principal_role = 'superadmin' if sender_id and sender_id == args.superadmin_id else 'reader' if sender_id and sender_id == args.reader_id else 'member'
        identity_label = '管理员' if principal_role == 'superadmin' else '付费学员' if tier == 'paid' else '学员' 
        # unique preserve order
        seen = set()
        ext_ids = [x for x in ext_ids if not (x in seen or seen.add(x))]
        cap = match_capsule(pid, ext_ids) if ext_ids else None
        if cap:
            mem = build_capsule_text(cap)
            if mem:
                lines.append('与数字员工此前的私聊记忆：\n' + mem)
                with_memory += 1
        context = '\n'.join(lines).strip()
        if context or sender_id:
            output_profiles[pid] = {
                'name': name, 'identityLabel': identity_label,
                'principalRole': principal_role,
                'wechatSenderId': sender_id,
                'context': context[:MAX_CONTEXT],
                'hasLearning': bool(learn_lines), 'hasWechatMemory': bool(cap)
            }
    payload = {'version': 1, 'generatedAt': int(time.time() * 1000), 'profiles': output_profiles}
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = out_path.with_suffix(out_path.suffix + '.tmp')
    tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding='utf-8')
    os.chmod(tmp, 0o640)
    try:
        gid = grp.getgrnam('voice-call').gr_gid
        shutil.chown(tmp, 'root', gid)
    except Exception:
        pass
    os.replace(tmp, out_path)
    print(json.dumps({'profiles': len(output_profiles), 'withLearning': with_learning, 'withWechatMemory': with_memory, 'bytes': out_path.stat().st_size}))


if __name__ == '__main__':
    main()
