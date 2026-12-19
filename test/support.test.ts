import { describe, it, expect } from 'vitest';
import { newTicket, addNote, visibleTickets, sortTickets, unreadCount, type Ticket } from '../src/support/tickets';

const amy = { id: 'amy', name: 'Amy Test' };
const boss = { id: 'george', name: 'George', admin: true };
const mk = (id: string, at: number, by = amy) => newTicket({ kind: 'problem', title: `T ${id}`, text: 'It broke' }, by, at, id) as Ticket;

describe('support tickets', () => {
  it('needs some words', () => {
    expect(newTicket({ title: ' ', text: '' }, amy, 1, 'x')).toHaveProperty('error');
    const t = newTicket({ kind: 'idea', text: 'Add a dark mode\nmore detail' }, amy, 1, 'x') as Ticket;
    expect(t.kind).toBe('idea'); expect(t.title).toBe('Add a dark mode'); expect(t.status).toBe('new');
  });
  it('only the admin changes the status', () => {
    const t = mk('a', 1);
    expect(addNote(t, { ...amy, admin: false }, { status: 'resolved' }, 2)).toHaveProperty('error');
    const w = addNote(t, boss, { status: 'working', text: 'Looking now' }, 2) as Ticket;
    expect(w.status).toBe('working'); expect(w.notes[0].status).toBe('working');
  });
  it('someone else cannot write on your ticket', () => {
    expect(addNote(mk('a', 1), { id: 'bob', name: 'Bob', admin: false }, { text: 'hi' }, 2)).toHaveProperty('error');
  });
  it('the sender writing on a resolved ticket opens it again', () => {
    const r = addNote(mk('a', 1), boss, { status: 'resolved' }, 2) as Ticket;
    const back = addNote(r, { ...amy, admin: false }, { text: 'Still broken' }, 3) as Ticket;
    expect(back.status).toBe('new');
  });
  it('agents see only their own; open first', () => {
    const all = [mk('a', 1), mk('b', 2, { id: 'bob', name: 'Bob' }), addNote(mk('c', 3), boss, { status: 'resolved' }, 4) as Ticket];
    expect(visibleTickets(all, { id: 'amy', admin: false }).map(t => t.id)).toEqual(['a', 'c']);
    expect(sortTickets(all).map(t => t.id)).toEqual(['b', 'a', 'c']);
  });
  it('counts what is unread', () => {
    const t = mk('a', 1);
    expect(unreadCount([t], boss, {})).toBe(1);   // new for George
    const ans = addNote(t, boss, { text: 'Fixed?', status: 'working' }, 5) as Ticket;
    expect(unreadCount([ans], { id: 'amy', admin: false }, {})).toBe(1);
    expect(unreadCount([ans], { id: 'amy', admin: false }, { a: 6 })).toBe(0);
    expect(unreadCount([ans], boss, {})).toBe(0);
  });
});
