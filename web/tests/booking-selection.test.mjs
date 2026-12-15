import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingClientFilter, selectedBookingClient } from '../src/services/bookingSelection.ts';
import { filterStudentBookingWeeks, getStudentBookingTargetDate, pickStudentDefaultWeek,
  pickDefaultWeekForDate, formatWeekKey, getMondayOfWeek } from '../src/data/seedCatalog.ts';

const examples = [
  {id:'a',name:'João Teste',phone:'000 000 001'},
  {id:'b',name:'Inês Teste',phone:'000 000 002'},
  {id:'c',name:'Luís Teste',phone:''}
];
test('booking search ignores accents, case and phone spaces without changing the profiles',()=>{
  for (const [q,expected] of [[' João ',['a']],['JOAO',['a']],['ine\u0302s',['b']],
    ['000 002',['b']],['luis',['c']],['TestE',['a','b','c']],['  ',['a','b','c']],
    ['outra',[]],['999',[]]]) {
    assert.deepEqual(examples.filter(bookingClientFilter(q)).map(c=>c.id),expected);
  }
  assert.equal(examples[0].name,'João Teste');
  assert.equal(examples[1].phone,'000 000 002');
});
test('booking actions only address a client in the visible search and status results',()=>{
  assert.equal(selectedBookingClient(examples,'b'),examples[1]);
  assert.equal(selectedBookingClient(examples.filter(bookingClientFilter('ines')),'a'),examples[1]);
  assert.equal(selectedBookingClient(examples.slice(2),'b'),examples[2]);
  assert.equal(selectedBookingClient([],'b'),null);
});
const week = date => ({
  weekKey:formatWeekKey(getMondayOfWeek(date)),startDateMillis:getMondayOfWeek(date).getTime(),published:true
});
test('the student booking week changes on Sunday without changing the trainer week or the input date',()=>{
  for (const day of ['2026-03-29','2026-10-25','2027-01-03','2028-12-31']) {
    const sunday = new Date(day+'T00:05:00');
    const original = sunday.getTime();
    const previous = week(sunday);
    const target = new Date(sunday);
    target.setDate(target.getDate()+1);
    const next = week(target);
    target.setDate(target.getDate()+7);
    const later = week(target);
    const weeks = [later,previous,next];
    assert.deepEqual(filterStudentBookingWeeks(weeks,sunday),[later,next]);
    assert.equal(pickStudentDefaultWeek(weeks,sunday),next);
    assert.equal(pickStudentDefaultWeek([previous,later],sunday),later);
    assert.equal(pickStudentDefaultWeek([previous],sunday),null);
    assert.equal(pickDefaultWeekForDate(weeks,sunday),previous);
    assert.equal(getStudentBookingTargetDate(sunday).getDay(),1);
    assert.equal(sunday.getTime(),original);
    assert.deepEqual(weeks,[later,previous,next]);
    for (let days=1;days<=6;days++) {
      const earlier = new Date(sunday);
      earlier.setDate(earlier.getDate()-days);
      assert.deepEqual(filterStudentBookingWeeks(weeks,earlier),weeks);
      assert.equal(pickStudentDefaultWeek(weeks,earlier),previous);
    }
  }
});
