'use strict';
// Compose the web emulator policy in memory. Keep the existing field and
// operation validations, adding per-student checks. Nothing is written to disk.
function sandboxRules(source) {
  const claims = [...source.matchAll(/request\.auth\.token\.email\.lower\(\) == '([^'\s]+@[^'\s]+)'/g)];
  if (claims.length !== 1) throw Error('Review synthetic admin fixture');
  source = source.replaceAll(claims[0][1],'admin@example.invalid');
  const marker = '    function isStudioMember(userId) {';
  if (source.split(marker).length !== 2) throw Error('Review studio policy');
  const end = source.indexOf('    function canAccessStudio(userId)', source.indexOf(marker));
  if (end < 0) throw Error('Review access policy');
  let result = source.slice(0,source.indexOf(marker)) + `
    match /users/{userId}/student_access/{memberId} {
      // If the local access service is down, a device can still lock itself.
      // Assigning, extending or unlocking a grant remains trusted-only.
      allow update: if isSignedIn() && request.auth.uid == memberId &&
        request.resource.data.locked == true &&
        request.resource.data.diff(resource.data).affectedKeys().hasOnly(['locked']);
    }
    function studentGrant(userId) {
      return get(/databases/$(database)/documents/users/$(userId)/student_access/$(request.auth.uid)).data;
    }
    function validStudentGrant(userId) {
      let grant = studentGrant(userId);
      let profile = get(/databases/$(database)/documents/users/$(userId)/clients/$(grant.clientId)).data;
      let version = profile.get('accessVersion', 0);
      return grant.active == true && grant.get('locked', false) == false && profile.active == true &&
             grant.confirmedAt is timestamp &&
             grant.confirmedAt <= request.time + duration.value(30, 's') &&
             request.time < grant.confirmedAt + duration.value(8, 'h') &&
             version is int && version >= 0 && version <= 2147483647 &&
             grant.get('accessVersion', 0) is int && grant.get('accessVersion', 0) == version &&
             get(/databases/$(database)/documents/pt_accounts/$(userId)).data.status == 'APPROVED' &&
             get(/databases/$(database)/documents/users/$(userId)/portal_members/$(request.auth.uid)).data.inviteCode ==
             get(/databases/$(database)/documents/users/$(userId)/settings/studio).data.studentPortalCode;
    }
    function isWeekWriter(userId) {
      return isSignedIn() && request.auth.token.get('nsWeekWriter', false) == true && validStudentGrant(userId);
    }
    function isStudentRecord(userId, clientId) {
      return isStudioMember(userId) && studentGrant(userId).clientId == clientId;
    }
    function isStudentPlan(userId, planId) {
      return isStudentRecord(userId, get(/databases/$(database)/documents/users/$(userId)/workout_plans/$(planId)).data.clientId);
    }
    function localKey(first, second, width) {
      let key = first + '_' + second;
      return key.size() > width ? key[0:width] : key;
    }
    function activeNotice(userId, noticeId) {
      let notice = get(/databases/$(database)/documents/users/$(userId)/studio_announcements/$(noticeId)).data;
      return notice.userId == userId && notice.active == true && notice.expiresAtMillis > request.time.toMillis();
    }
    function validQueueSession(userId, sessionId, weekKey) {
      let slot = get(/databases/$(database)/documents/users/$(userId)/sessions/$(sessionId)).data;
      return slot.userId == userId && slot.weekKey == weekKey && !isPtOnlySessionData(slot);
    }
    function isStudentItem(userId, planId, itemId) {
      let item = get(/databases/$(database)/documents/users/$(userId)/workout_plan_items/$(itemId)).data;
      return item.planId == planId && isStudentPlan(userId, planId);
    }
    function isStudioMember(userId) {
      return isSignedIn() && validStudentGrant(userId);
    }
    ` + source.slice(end);
  const privateKinds = new Set(['clients','bookings','week_responses','payments','fidelizacoes',
    'workout_plans','workout_plan_items','physical_assessments','workout_load_logs',
    'waitlist_entries','announcement_reads','workout_feedback']);
  let kind;
  let wrapping = false;
  let scopedAgenda = false;
  const guardedMemberWrites = new Set();
  const writeGuards = new Set();
  const seen = new Set();
  result = result.split('\n').map(line => {
    const header = /^      match \/([a-z_]+)\//.exec(line);
    if (header) kind = header[1];
    if (kind === 'portal_members') {
      const op = /^        allow (create|update): if /.exec(line)?.[1];
      if (op) {
        guardedMemberWrites.add(op);
        const guard = op === 'create' ? "!('clientId' in incoming())" :
          "!incoming().diff(existing()).affectedKeys().hasAny(['clientId'])";
        return line.replace(': if ',': if '+guard+' && ');
      }
    }
    if (kind === 'sessions' && line === '        allow list: if canAccessStudio(userId);') {
      // Only the emulated server reader can list mixed legacy session records.
      // It filters the snapshot before sending any rows to the student.
      if (scopedAgenda) throw Error('Review agenda coverage');
      scopedAgenda = true;
      return "        allow list: if isOwner(userId) || (isStudioMember(userId) && request.auth.token.get('nsAgendaReader',false) == true);";
    }
    if (kind === 'sessions' && line.startsWith('        allow get: if ')) {
      // The service needs to exclude private bookings inside its transaction.
      writeGuards.add('sessions:get');
      return line.replace(': if isOwner(userId) || ',': if isOwner(userId) || isWeekWriter(userId) || ');
    }
    if (kind === 'sessions' && line.startsWith('        allow update: if ')) {
      writeGuards.add('sessions:update');
      return line.replace(': if ',': if (isOwner(userId) || isWeekWriter(userId)) && ');
    }
    if (kind === 'pt_notifications' && line.startsWith('        allow create: if ')) {
      writeGuards.add('pt_notifications:create');
      return line.replace(': if ',': if (isOwner(userId) || isStudentRecord(userId,incoming().clientId)) && ');
    }
    if (!privateKinds.has(kind)) return line;
    const match = /^(        allow (get|list|create|update|delete): if )(.+)$/.exec(line);
    if (!match) {
      if (!wrapping || !line.includes(';')) return line;
      wrapping = false;
      return line.replace(';', ');');
    }
    if (wrapping) throw Error('Review multiline access condition');
    const [,prefix,op,rest] = match;
    if (op === 'get' || op === 'list') seen.add(kind + ':' + op);
    let restriction;
    if (kind === 'clients') {
      restriction = op === 'create' || op === 'list' ? 'false' : 'isStudentRecord(userId,clientId)';
    } else {
      const field = kind === 'workout_plan_items' ? 'planId' : 'clientId';
      const check = kind === 'workout_plan_items' ? 'isStudentPlan' : 'isStudentRecord';
      const own = data => check + '(userId,' + data + '.' + field + ')';
      restriction = op === 'create' ? own('request.resource.data') : own('resource.data');
      if (kind === 'bookings' && op === 'get') {
        restriction = "(resource == null && isWeekWriter(userId)) || " + restriction;
      }
      if (kind === 'week_responses' && op === 'get') {
        // A student's first booking may precede any weekly response.
        restriction = "(resource == null && isStudioMember(userId) && isValidId(studentGrant(userId).clientId) && responseId.matches('^.+_' + studentGrant(userId).clientId + '$')) || " + restriction;
      }
      if (kind === 'week_responses' && op === 'create') {
        restriction += " && responseId == request.resource.data.weekKey + '_' + request.resource.data.clientId";
      }
      if (op === 'create') {
        const scope = {
          announcement_reads: 'readId == localKey(incoming().announcementId,incoming().clientId,128) && isValidId(incoming().announcementId) && activeNotice(userId,incoming().announcementId)',
          waitlist_entries: 'entryId == localKey(incoming().sessionId,incoming().clientId,120) && isValidId(incoming().sessionId) && validQueueSession(userId,incoming().sessionId,incoming().weekKey)',
          workout_feedback: 'isValidId(incoming().planId) && isStudentPlan(userId,incoming().planId)',
          workout_load_logs: 'isValidId(incoming().planId) && isValidId(incoming().planItemId) && isStudentItem(userId,incoming().planId,incoming().planItemId)'
        }[kind];
        if (scope) {
          writeGuards.add(kind+':'+op);
          restriction += ' && ('+scope+')';
        }
      }
      // A member update must keep the original owner or parent plan.
      if (op === 'update') restriction += ' && request.resource.data.'+field+' == resource.data.'+field;
      if (kind === 'announcement_reads' && op === 'update') restriction = 'false';
      if (['bookings','week_responses'].includes(kind) && !['get','list'].includes(op)) {
        writeGuards.add(kind+':'+op);
        // The per-record restriction already validates the current grant.
        restriction = "isSignedIn() && request.auth.token.get('nsWeekWriter',false) == true && ("+restriction+")";
      }
    }
    wrapping = !rest.includes(';');
    return prefix + '(isOwner(userId) || (' + restriction + ')) && (' + rest.replace(';', ');');
  }).join('\n');
  if (writeGuards.size !== 13) throw Error('Review weekly write coverage');
  if (guardedMemberWrites.size !== 2 || !scopedAgenda || seen.size !== privateKinds.size * 2) throw Error('Review student collection coverage');
  if (wrapping) throw Error('Incomplete rule');
  return result;
}
module.exports = {sandboxRules};
