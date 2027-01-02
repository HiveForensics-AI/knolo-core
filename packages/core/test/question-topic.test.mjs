import assert from 'node:assert/strict';
import test from 'node:test';
import { topicOfQuestion } from '../dist/utils/question_topic.js';

test('only words that phrase the question are left out', () => {
  for (const [question, topic] of [
    ['What\u2019s the refund window?', 'refund window?'],
    ['Do I have to pay? If so, when is it due?', 'pay? due?'],
    ['Why is it not refunded?', 'not refunded?'],
    // Quoted words, the last word, and words with a capital letter stay.
    ['Where is "how to pay" explained?', '"how to pay" explained?'],
    ['What is a will?', 'will?'],
    ['Who is in IT?', 'IT?'],
    ['Is the office open in May or June?', 'office open May June?'],
    [
      'What is a \u201cwhat if\u201d analysis?',
      '\u201cwhat if\u201d analysis?',
    ],
    ['What is a Type I error?', 'Type I error?'],
    ['Where does Dr. May work?', 'Dr. May work?'],
  ]) {
    assert.equal(topicOfQuestion(question), topic);
  }
});

test('a search that is not a question stays as written', () => {
  for (const question of [
    'refund   policy',
    'IT support hours',
    'A record',
    'May sales report',
    'if statement',
    'What',
    'the',
    '???',
    '\ud658\ubd88\uc740 \uc5b8\uc81c \ub418\ub098\uc694?',
  ]) {
    assert.equal(topicOfQuestion(question), question);
  }
});
