#!/usr/bin/env python3
"""Builds student-accounts.rules from the production rules, so every validator is
the production one and only the access conditions change. Run it again whenever
firestore.rules changes. Nothing here deploys."""
import pathlib
import re

HERE = pathlib.Path(__file__).parent
rules = (HERE.parent.parent / 'firestore.rules').read_text()


def block(name):
    """Returns the span of `match /<name>/{...} { ... }`."""
    start = rules.index(f'      match /{name}/')
    end = rules.index('\n      }\n', start) + len('\n      }\n')
    return start, end


def edit(name, old, new, count=1):
    global rules
    start, end = block(name)
    body = rules[start:end]
    found = body.count(old)
    assert found == count, (name, old, found)
    rules = rules[:start] + body.replace(old, new) + rules[end:]


def replace(old, new):
    global rules
    assert rules.count(old) == 1, old
    rules = rules.replace(old, new)


HELPERS = (HERE / 'rules-helpers.rules').read_text()
MATCHES = (HERE / 'rules-matches.rules').read_text()

# Old shared-code access keeps working until the trainer closes it.
replace('''    function isStudioMember(userId) {
      return isSignedIn() &&
             exists(/databases/$(database)/documents/users/$(userId)/portal_members/$(request.auth.uid));
    }
''', HELPERS)

# Data every student of the studio needs.
for name in ('weeks', 'sessions', 'exercises', 'waitlist_entries', 'studio_announcements'):
    start, end = block(name)
    body = rules[start:end]
    body = re.sub(r'(allow list: if )canAccessStudio\(userId\);', r'\1canAccessStudio(userId) || anyStudent(userId);', body)
    body = re.sub(r'(allow get: if [^\n]*)canAccessStudio\(userId\)', r'\1(canAccessStudio(userId) || anyStudent(userId))', body)
    rules = rules[:start] + body + rules[end:]
edit('settings', 'allow get: if canAccessStudio(userId)', 'allow get: if (canAccessStudio(userId) || anyStudent(userId))')

edit('sessions', 'allow update: if canAccessStudio(userId)', 'allow update: if (canAccessStudio(userId) || anyStudent(userId))')
edit('sessions', '(isStudioMember(userId) && !isPtOnlySessionData', '((isStudioMember(userId) || anyStudent(userId)) && !isPtOnlySessionData')

# Data that belongs to one student.
OWN = ('bookings', 'week_responses', 'payments', 'fidelizacoes', 'workout_plans', 'physical_assessments',
       'workout_load_logs', 'announcement_reads', 'workout_feedback', 'waitlist_entries', 'pt_notifications')
for name in OWN:
    start, end = block(name)
    lines = rules[start:end].split('\n')
    verb = None
    for n, line in enumerate(lines):
        found = re.match(r'\s*allow (get|list|create|update|delete):', line)
        if found:
            verb = found.group(1)
        who = 'incoming().clientId' if verb == 'create' else 'existing().clientId'
        own = f'ownStudent(userId, {who})'
        if name != 'waitlist_entries' or verb not in ('get', 'list'):
            line = line.replace('canAccessStudio(userId)', f'(canAccessStudio(userId) || {own})')
        if name == 'payments' and verb in ('get', 'list'):
            line = line.replace('isStudioMember(userId)', f'isStudioMember(userId) || {own}')
        lines[n] = line
    rules = rules[:start] + '\n'.join(lines) + rules[end:]

# The app reads its notice confirmation before creating it, and deletes the week's
# "not this week" answer (which usually does not exist) together with every booking.
edit('announcement_reads', 'allow get: if (', 'allow get: if (missingOwn(userId, readId) || ')
edit('week_responses', 'allow delete: if (', 'allow delete: if (missingOwn(userId, responseId) || ')

# Plan items carry no clientId: ownership comes from their plan.
edit('workout_plan_items', 'allow get: if canAccessStudio(userId)', 'allow get: if (canAccessStudio(userId) || studentPlan(userId, existing().planId))')
edit('workout_plan_items', 'allow list: if canAccessStudio(userId);', 'allow list: if canAccessStudio(userId) || studentPlan(userId, existing().planId);')
edit('workout_plan_items', 'allow update: if canAccessStudio(userId)', 'allow update: if (canAccessStudio(userId) || studentPlan(userId, existing().planId))')
edit('workout_plan_items', '(isStudioMember(userId) && incoming()', '((isStudioMember(userId) || studentPlan(userId, existing().planId)) && incoming()')

edit('clients', 'allow get: if canAccessStudio(userId)', 'allow get: if (canAccessStudio(userId) || ownStudent(userId, clientId))')
edit('clients', 'allow update: if canAccessStudio(userId)', 'allow update: if (canAccessStudio(userId) || ownStudent(userId, clientId))')
edit('clients', '''                           (
                             isStudioMember(userId) &&
                             incoming().diff(existing()).affectedKeys().hasOnly(['birthDate', 'updatedAt'])''', '''                           (
                             (isStudioMember(userId) || ownStudent(userId, clientId)) &&
                             incoming().diff(existing()).affectedKeys().hasOnly(['birthDate', 'updatedAt'])''')
edit('clients', '        allow delete:', '        allow create: if registers(userId, clientId);\n        allow delete:')

replace('      match /portal_members/{memberUid} {', MATCHES + '      match /portal_members/{memberUid} {')

# Same checks, cheaper order. `a || b` decides the same as `b || a`; the rules stop
# at the first true one, so each kind of session tries its own check first.
# (`own` costs the grant and the record; `shared` costs the membership and the flag.)
SHARED = r'(?:canAccessStudio|isStudioMember)\(userId\)'
OWN_CHECK = r'(?:ownStudent\(userId, (?:existing\(\)\.clientId|incoming\(\)\.clientId|clientId)\)|anyStudent\(userId\)|studentPlan\(userId, existing\(\)\.planId\))'
def cheapest_first(match):
    shared, own = match[1], match[2]
    ordered = f'(isPortalDevice() ? ({shared} || {own}) : ({own} || {shared}))'
    # The owner needs no lookup at all, so the owner check comes before everything.
    if shared == 'canAccessStudio(userId)':
        return f'(isOwner(userId) || {ordered})'
    return ordered
rules, reordered = re.subn(rf'({SHARED}) \|\| ({OWN_CHECK})', cheapest_first, rules)
assert reordered > 30, reordered

header = '''// GENERATED by build-rules.py from firestore.rules. Do not edit.
// PROTOTYPE, emulator only. Never deploy without Pedro's approval.
'''
(HERE / 'student-accounts.rules').write_text(header + rules)
