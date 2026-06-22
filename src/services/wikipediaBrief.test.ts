import { describe, expect, it } from 'vitest';
import { extractWikipediaIntelSubject, wikipediaEnglishHintForSubjectPhrase } from './wikipediaBrief';

describe('extractWikipediaIntelSubject', () => {
  it('extracts Russian «что такое»', () => {
    expect(extractWikipediaIntelSubject('Что такое Сбербанк?', 'что такое сбербанк')).toBe('сбербанк');
  });
  it('extracts «расскажи про»', () => {
    expect(extractWikipediaIntelSubject('расскажи про роснефть', 'расскажи про роснефть')).toBe('роснефть');
  });
  it('extracts what is', () => {
    expect(extractWikipediaIntelSubject('What is Apple', 'what is apple')).toBe('apple');
  });
  it('extracts «объясни что такое»', () => {
    expect(extractWikipediaIntelSubject('Объясни мне что такое золото', 'объясни мне что такое золото')).toBe('золото');
  });
  it('extracts «дай инфу про»', () => {
    expect(extractWikipediaIntelSubject('Дай инфу про Сбербанк', 'дай информацию про сбербанк')).toBe('сбербанк');
  });
});

describe('wikipediaEnglishHintForSubjectPhrase', () => {
  it('maps common names', () => {
    expect(wikipediaEnglishHintForSubjectPhrase('роснефть')).toBe('Rosneft');
    expect(wikipediaEnglishHintForSubjectPhrase('эпл')).toBe('Apple Inc.');
    expect(wikipediaEnglishHintForSubjectPhrase('золото')).toBe('Gold');
  });
});
