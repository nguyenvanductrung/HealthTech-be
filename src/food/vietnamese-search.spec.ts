import { foldVietnamese, foldedSql, searchTerms } from './vietnamese-search';

describe('Vietnamese food search', () => {
  it('matches accented, uppercase and decomposed Vietnamese input', () => {
    for (const input of ['Phở Bò', 'PHỞ BÒ', 'Phở Bò'.normalize('NFD'), 'pho bo']) {
      expect(searchTerms(input)).toEqual(['%pho%', '%bo%']);
    }
    expect(foldVietnamese('Đậu ĐỎ')).toBe('dau do');
  });
  it('escapes LIKE wildcards instead of expanding user input', () => {
    expect(searchTerms('100% a_b c\\d')).toEqual(['%100\\%%', '%a\\_b%', '%c\\\\d%']);
    expect(searchTerms('   ')).toEqual([]);
  });
  it('generates a one-to-one PostgreSQL translation table', () => {
    const sql = foldedSql('food.name');
    const [, from, to] = sql.match(/, '([^']+)', '([^']+)'/) || [];
    expect(from.length).toBe(to.length);
    expect(to).toBe(foldVietnamese(from));
    expect(sql).toContain('translate(lower(food.name)');
  });
});
