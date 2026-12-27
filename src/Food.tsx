import { useId } from 'react'
import { householdIcons, type Space } from './inventory'

export const foods = [
  ['우유', /우유|두유|밀크/],
  ['딸기', /딸기/],
  ['달걀', /계란|달걀|메추리/],
  ['브로콜리', /브로콜리|브로컬리/],
  ['연어', /연어|생선|고등어|참치|회$/],
  ['요거트', /요거트|요구르트|요거르트|요플레|요구라트/],
  ['당근', /당근/],
  ['식빵', /빵|토스트/],
  ['치즈', /치즈/],
  ['사과', /사과/],
  ['고기', /닭|고기|안심|삼겹|스테이크|소고기/],
  ['아이스크림', /아이스크림|빙과|빙수/],
] as const

const others: [RegExp, string][] = [
  [/김치|배추|양상추|시금치|상추|깻잎|대파|파$|채소|양배추/, '🥬'],
  [/토마토/, '🍅'],
  [/바나나/, '🍌'],
  [/수박/, '🍉'],
  [/오렌지|귤|한라봉/, '🍊'],
  [/포도/, '🍇'],
  [/복숭아/, '🍑'],
  [/레몬/, '🍋'],
  [/옥수수/, '🌽'],
  [/아보카도/, '🥑'],
  [/버섯/, '🍄'],
  [/오이|호박/, '🥒'],
  [/감자/, '🥔'],
  [/맥주/, '🍺'],
  [/와인/, '🍷'],
  [/주스|쥬스/, '🧃'],
  [/물$|음료|콜라|사이다/, '🥤'],
  [/새우/, '🍤'],
  [/밥|쌀/, '🍚'],
  [/면|라면/, '🍜'],
  [/만두/, '🥟'],
  [/케이크/, '🍰'],
  [/햄|베이컨/, '🥓'],
  [/꿀|잼/, '🍯'],
  [/두부|버터/, '🧈'],
]

export function Food({ name, space }: { name: string; space: Space }) {
  const prefix = useId().replace(/[^a-z0-9]/gi, '')
  const fill = (n: string) => 'url(#' + prefix + n + ')'
  if (space === '생활용품')
    return (
      <span className="emoji" aria-hidden>
        {householdIcons.find(([test]) => test.test(name))?.[1] ?? '🧺'}
      </span>
    )
  const id = foods.find(([, test]) => test.test(name))?.[0]
  if (!id)
    return (
      <span className="emoji" aria-hidden>
        {others.find(([test]) => test.test(name))?.[1] ?? '🥫'}
      </span>
    )
  const gradients = {
    milk: ['#fff', '#e0edf5'],
    blue: ['#71c7ff', '#2985de'],
    green: ['#a3db59', '#41a543'],
    red: ['#ff946b', '#eb383b'],
    orange: ['#ffb763', '#ff6b2e'],
    egg: ['#ffdfb3', '#da8645'],
    yellow: ['#ffe687', '#ffb02f'],
    brown: ['#ffc66d', '#c46e2f'],
    pink: ['#ffc4ba', '#ff8a75'],
  }
  const berry = (
    <g>
      <path d="M0 20C-7 19-27-10-13-14Q0-19 13-14C27-9 8 20 0 20Z" fill={fill('red')} />
      <path
        d="M-1-12Q-6-23-13-20L-8-15Q-15-15-18-9L-4-12L-1-6L3-12L16-9Q12-17 5-16L10-22Q3-22-1-12"
        fill={fill('green')}
      />
      <path d="M-9-6v2M6-6v2M-2-1v2M8 1v1M-8 3v1M1 9v1" stroke="#ffdf91" strokeWidth="2" />
    </g>
  )
  const egg = (
    <path
      d="M-9 1C-9-12 0-19 6-10Q10-4 10 2C10 14-9 14-9 1"
      fill={fill('egg')}
      stroke="#cb8845"
      strokeWidth=".55"
    />
  )
  return (
    <svg viewBox="0 0 72 72" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <defs>
        {Object.entries(gradients).map(([k, [a, b]]) => (
          <linearGradient id={prefix + k} key={k} x1=".22" y1="0" x2=".68" y2="1">
            <stop stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
        ))}
      </defs>
      {id === '우유' && (
        <g transform="rotate(-7 36 36)">
          <path d="M16 22 27 10H52L58 21V60L43 66 16 61Z" fill={fill('milk')} stroke="#c9dee9" />
          <path d="M16 22 27 10H52L43 25Z" fill={fill('blue')} />
          <path d="m43 25 15-4v39l-15 6Z" fill="#b9d8ee" />
          <path d="m43 25 7-10 8 6Z" fill="#84b9e5" />
          <rect x="26" y="5" width="27" height="6" rx="1.5" fill="#4098e7" />
          <path d="M16 50q5-5 14 2t13 1v13l-27-5Z" fill={fill('blue')} />
          <path d="m43 53 15-6v13l-15 6Z" fill="#327fd4" />
          <path d="M29 30Q16 45 29 46Q42 45 29 30Z" fill={fill('blue')} />
          <path d="M25.5 40q0 2 2 3" stroke="white" strokeWidth="1.6" />
        </g>
      )}
      {id === '딸기' && (
        <>
          <g transform="translate(42 27) rotate(30)">{berry}</g>
          <g transform="translate(47 45) rotate(45)">{berry}</g>
          <g transform="translate(25 41) rotate(-22) scale(1.14)">{berry}</g>
        </>
      )}
      {id === '달걀' && (
        <g transform="rotate(-8 36 36)">
          <path d="M6 31 18 20H58L67 32 56 52H16Z" fill="#c69962" />
          {[19, 35, 51].map((x) => (
            <g transform={'translate(' + x + ' 26)'} key={x}>
              {egg}
            </g>
          ))}
          <path d="m6 30 51 3 10-4-4 18-13 10-40-6Z" fill="#b5ced2" />
          {[17, 34, 51].map((x) => (
            <g transform={'translate(' + x + ' 39)'} key={x}>
              {egg}
            </g>
          ))}
          <path d="M5 37 57 43 67 33 64 50 54 61 9 55Z" fill="#90afb6" />
          <path d="m5 37 53 6-4 18-44-5Z" fill="#d8e7e8" />
          <path d="M6 37 57 43 67 33" stroke="#f1f9f9" strokeWidth="3" />
          <path d="m21 43 2 11m16-9-2 11" stroke="#afc8cf" strokeWidth="3" />
        </g>
      )}
      {id === '브로콜리' && (
        <g transform="rotate(22 36 36)">
          <path
            d="M17 28 27 48 26 65Q36 68 43 64L42 51 58 30 49 25 39 40 40 19H27L31 41 23 24Z"
            fill={fill('green')}
          />
          <path d="m32 48 1 12m5-11 4-6" stroke="#bfea75" strokeWidth="3" />
          {[
            [19, 29, 13],
            [29, 20, 12],
            [43, 19, 12],
            [54, 30, 12],
            [34, 30, 12],
          ].map(([x, y, r], i) => (
            <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
              <circle r={r} fill={i === 2 || i === 0 ? '#389a50' : '#288c54'} />
              <circle cx="-2" cy="-2" r={r - 2} fill={i === 2 || i === 0 ? '#57b84b' : '#42a64f'} />
              <path d="M-8-4q0-4 5-4" stroke="#85d357" strokeWidth="3" />
            </g>
          ))}
        </g>
      )}
      {id === '연어' && (
        <g transform="rotate(-18 36 36)">
          <path d="m5 27 61 8-3 16Q49 61 6 52Z" fill="#566472" />
          <path d="M5 28 66 31 64 48Q48 56 6 48Z" fill="#ed704c" />
          <path d="M5 27Q29 8 43 17Q56 22 66 31Q54 42 5 36Z" fill="#ff9772" />
          <path
            d="M14 21 20 30 18 37M24 17 32 30 29 37M36 16 44 30 42 37M49 21 55 30 55 35"
            stroke="#ffddbd"
            strokeWidth="3"
          />
          <path d="m18 38 1 10m10-10 1 12m12-12v12m13-14-1 12" stroke="#ffb696" strokeWidth="2.5" />
        </g>
      )}
      {id === '요거트' && (
        <g transform="rotate(6 36 36)">
          <path d="M11 19 18 59Q36 69 54 59L61 19Z" fill={fill('milk')} stroke="#bfdcea" />
          <path d="M14 33Q36 41 58 33L55 53Q35 59 17 53Z" fill="#7b8aea" />
          <ellipse cx="36" cy="18" rx="29" ry="11" fill="#607add" />
          <ellipse cx="36" cy="15" rx="28" ry="9" fill="#a4baff" />
          <ellipse cx="36" cy="15" rx="21" ry="6" fill="#eef5ff" />
          <circle cx="36" cy="45" r="11" fill="white" />
          <circle cx="34" cy="46" r="5" fill="#685aad" />
          <circle cx="40" cy="48" r="4" fill="#474595" />
          <path d="M37 43Q35 37 43 38Q43 43 37 43" fill="#5fb44e" />
        </g>
      )}
      {id === '당근' && (
        <g transform="rotate(37 36 36)">
          <path d="M36 26Q12 5 26 5L34 15Q31-4 40 1L39 17Q55 0 51 13Z" fill={fill('green')} />
          <path d="M22 27C22 14 50 14 50 27S40 69 36 69 22 39 22 27Z" fill={fill('orange')} />
          <path d="M23 29h10m8 8h6m-19 8h6" stroke="#e46b2b" strokeWidth="3" />
        </g>
      )}
      {id === '식빵' && (
        <g transform="rotate(10 36 36)">
          <path d="M12 33C-5 7 60-2 64 20Q68 29 60 32V56L48 63H12Z" fill={fill('brown')} />
          <path d="M12 34C-9 5 68 5 48 34V61H12Z" fill="#ffe6ae" stroke="#d38235" strokeWidth="4" />
        </g>
      )}
      {id === '치즈' && (
        <>
          <path d="M6 40 49 12Q65 17 66 30L6 54Z" fill="#ffe591" />
          <path d="M6 40 66 30V51L6 61Z" fill={fill('yellow')} />
          {[
            [40, 27],
            [28, 48],
            [54, 43],
          ].map(([cx, cy]) => (
            <circle key={cx} cx={cx} cy={cy} r="4.5" fill="#ef9a27" />
          ))}
        </>
      )}
      {id === '사과' && (
        <>
          <path d="M36 21C-6 4 8 77 36 62 64 77 78 4 36 21" fill={fill('red')} />
          <path d="M36 22 32 7" stroke="#935136" strokeWidth="4" />
          <path d="M35 15Q54-4 56 13Q41 20 35 15" fill={fill('green')} />
          <path d="M17 35Q18 28 23 28" stroke="#ffc0ae" strokeWidth="4" />
        </>
      )}
      {id === '고기' && (
        <>
          <path d="M11 31Q22 9 46 13C62 14 75 46 55 55Q14 70 7 51Z" fill="#dd7162" />
          <path
            d="M8 36Q25 5 46 11C65 14 72 38 51 48Q-1 65 8 36"
            fill={fill('pink')}
            stroke="#ffdbbf"
            strokeWidth="4"
          />
          <path d="M35 14Q29 25 44 32L53 46M31 24 11 37" stroke="#ffdfc7" strokeWidth="3" />
        </>
      )}
      {id === '아이스크림' && (
        <g transform="rotate(23 36 36)">
          <path d="M17 30 36 70 55 30Z" fill={fill('brown')} />
          <circle cx="36" cy="24" r="20" fill="#ffacb0" />
          <path d="M19 31Q36 35 53 31" stroke="#ffdee6" strokeWidth="9" />
        </g>
      )}
    </svg>
  )
}
