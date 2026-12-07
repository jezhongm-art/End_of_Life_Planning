export const QUIZ_ROOTS = {
  contacts: 'q_contacts_1',
  medical: 'q_medical_1',
  money: 'q_money_1',
  house: 'q_house_1',
  digital: 'q_digital_1',
  grave: 'q_grave_1',
  belongings: 'q_belongings_1',
  family: 'q_family_2'
}

export const BASE_QUIZ_SEQUENCE = [
  'q_contacts_1',
  'q_medical_1',
  'q_money_1',
  'q_house_1',
  'q_digital_1',
  'q_grave_1',
  'q_belongings_1',
  'q_family_2'
]

export const QUIZ_NODES = {
  /* 1. 緊急時の連絡先 */
  q_contacts_1: {
    topic: 'contacts',
    label: '緊急時の連絡先',
    text: '急に入院したときなどに連絡する人の番号を、すぐわかるように整理していますか？',
    opts: [
      {
        value: 'organized',
        t: '整理してあり、すぐ確認できる',
        known: ['contacts'],
        reason: '緊急時の連絡先をすでに整理できています。'
      },
      {
        value: 'partial',
        t: '一部だけ把握している（まだ整理できていない）',
        suggest: 'contacts',
        weight: 2,
        reason: 'いざというときにすぐ確認できるよう、連絡先をひとまとめにしておくと安心です。'
      },
      {
        value: 'not_listed',
        t: 'まだまとめていない',
        suggest: 'contacts',
        weight: 3,
        reason: 'いざというときに連絡が取れるよう、緊急連絡先をまとめることが最優先で役立ちます。'
      },
      { value: 'skip', t: 'わからない・スキップ', skip: true }
    ]
  },

  /* 2. 医療・介護の希望 */
  q_medical_1: {
    topic: 'medical',
    label: '医療・介護の希望',
    text: 'これからの治療や介護の希望を、記録に残したり誰かに伝えたりしていますか？',
    opts: [
      {
        value: 'shared',
        t: '記録に残したり、すでに伝えている',
        known: ['medical'],
        reason: '医療・介護の希望をすでに整理・共有できています。'
      },
      {
        value: 'has_wish_unshared',
        t: '希望はあるが、まだ伝えていない',
        suggest: 'medical',
        weight: 3,
        reason: 'お持ちの希望が伝わるよう、ノートや「希望・思い出帳」に整理することをおすすめします。'
      },
      {
        value: 'undecided',
        t: 'まだ決めていない・これから考えたい',
        suggest: 'medical',
        weight: 2,
        reason: '迷っている気持ちも含めて書き出しておくと、あとから相談しやすくなります。'
      },
      { value: 'skip', t: 'わからない・スキップ', skip: true }
    ]
  },

  /* 3. お金・通帳・保険 */
  q_money_1: {
    topic: 'money',
    label: 'お金・通帳・保険',
    text: '通帳や保険の書類のしまい場所を、家族や身近な人がわかるようにしていますか？',
    opts: [
      {
        value: 'shared',
        t: 'まとめてあり、伝えている',
        known: ['money', 'insurance'],
        reason: '通帳や保険書類のしまい場所をすでに整理・共有できています。'
      },
      {
        value: 'partial',
        t: '自分ではわかっているが、まだ伝えていない',
        suggestions: [
          {
            id: 'money',
            weight: 2,
            reason: '通帳や口座のしまい場所を一覧にして伝えておくと安心です。'
          },
          {
            id: 'insurance',
            weight: 2,
            reason: '保険証券や年金の控えの場所もあわせて共有しておくと安心です。'
          }
        ]
      },
      {
        value: 'not_shared',
        t: 'まだ整理していない・場所があいまい',
        suggestions: [
          {
            id: 'money',
            weight: 3,
            reason: '通帳や口座の場所を確かめて一覧にまとめるのがおすすめです。'
          },
          {
            id: 'insurance',
            weight: 3,
            reason: '入っている保険の内容や年金の控えを一度確認しておくと安心です。'
          }
        ]
      },
      { value: 'skip', t: 'わからない・スキップ', skip: true }
    ]
  },

  /* 4. 住まい・引き継ぎ */
  q_house_1: {
    topic: 'house',
    label: '住まい・引き継ぎ',
    text: '住まいの大切な書類や、財産を誰に引き継ぐかを確認していますか？',
    opts: [
      {
        value: 'accessible',
        t: '書類の場所も引き継ぎも確認できている',
        known: ['house', 'will'],
        reason: '住まいの書類や引き継ぎの備えを確認できています。'
      },
      {
        value: 'house_only',
        t: '書類の場所だけわかっている',
        known: ['house'],
        suggestions: [
          {
            id: 'will',
            weight: 2,
            reason: '自宅や預貯金を誰に引き継ぐか、遺言が必要かも一度確認しておくと安心です。'
          }
        ],
        reason: '住まいの大切な書類の場所は把握できています。'
      },
      {
        value: 'unknown',
        t: 'どちらもまだ確認していない',
        suggestions: [
          {
            id: 'house',
            weight: 3,
            reason: '住まいの契約書や権利書など、大切な書類のしまい場所を確かめるのがおすすめです。'
          },
          {
            id: 'will',
            weight: 2,
            reason: '相続や引き継ぎで困らないよう、遺言書の必要性も含めて確認しておくと安心です。'
          }
        ]
      },
      { value: 'skip', t: 'わからない・スキップ', skip: true }
    ]
  },

  /* 5. スマホ・ネット契約 */
  q_digital_1: {
    topic: 'digital',
    label: 'スマホ・ネット契約',
    text: 'スマホや毎月のネット契約について、契約会社などを一覧で残していますか？',
    opts: [
      {
        value: 'noted',
        t: '一覧にまとめている',
        known: ['digital'],
        reason: 'スマホやネット契約の情報を整理できています。'
      },
      {
        value: 'using',
        t: '使っているが、まだまとめていない',
        suggest: 'digital',
        weight: 3,
        reason: '携帯会社名や毎月の引き落とし先だけでも一覧に書き出しておくと、後の手続きで困りません。'
      },
      {
        value: 'unused',
        t: 'スマホやネット契約はほとんど使っていない',
        known: ['digital'],
        reason: 'スマホ・ネット契約の整理は現在不要です。'
      },
      { value: 'skip', t: 'わからない・スキップ', skip: true }
    ]
  },

  /* 6. お墓・葬儀・終活ノート */
  q_grave_1: {
    topic: 'grave',
    label: 'お墓・葬儀・終活ノート',
    text: 'お墓や葬儀の希望や、大切な思いをノートに書き残していますか？',
    opts: [
      {
        value: 'talked',
        t: 'すでに書いたり、家族と話したりしている',
        known: ['grave', 'note'],
        reason: 'お墓・葬儀の希望や終活ノートの整理が進んでいます。'
      },
      {
        value: 'has_wish_untalked',
        t: '少し考えたが、まだ書いていない',
        suggestions: [
          {
            id: 'note',
            weight: 2,
            reason: '大切な思いや希望を少しずつ終活ノートに書き留めていくのがおすすめです。'
          },
          {
            id: 'grave',
            weight: 2,
            reason: 'お墓や葬儀の希望の雰囲気だけでも「希望・思い出帳」やノートに書き留めておくと伝えやすくなります。'
          }
        ]
      },
      {
        value: 'undecided',
        t: 'まだ手をつけていない',
        suggestions: [
          {
            id: 'note',
            weight: 1,
            reason: 'まずは書けるところから、終活ノートづくりを始めてみませんか。'
          },
          {
            id: 'grave',
            weight: 1,
            reason: '無理に決めきらず、どんな雰囲気にしたいか少しずつ考えていけます。'
          }
        ]
      },
      { value: 'skip', t: 'わからない・スキップ', skip: true }
    ]
  },

  /* 7. 身の回りの品 */
  q_belongings_1: {
    topic: 'belongings',
    label: '身の回りの品',
    text: '大切な持ち物の譲り先や、身の回りの片付けは進めていますか？',
    opts: [
      {
        value: 'done',
        t: 'だいたい整理できている',
        known: ['belongings'],
        reason: '身の回りの品や譲りたいものの整理ができています。'
      },
      {
        value: 'partial',
        t: '少しずつ始めているが途中',
        suggest: 'belongings',
        weight: 1,
        reason: '無理のないペースで引き出し1段ずつ進めていけます。'
      },
      {
        value: 'not_started',
        t: 'まだ手をつけていない',
        suggest: 'belongings',
        weight: 2,
        reason: '特に大切な品物だけを2〜3個書き出すところから始められます。'
      },
      { value: 'skip', t: 'わからない・スキップ', skip: true }
    ]
  },

  /* 8. 家族との話し合い */
  q_family_2: {
    topic: 'family',
    label: '家族との話し合い',
    text: 'これからの準備について、ご家族や身近な人と話し合えていますか？',
    opts: [
      {
        value: 'often',
        t: 'よく話している',
        known: ['family'],
        reason: 'ご家族との話し合いの機会がすでにあります。'
      },
      {
        value: 'rarely',
        t: 'あまり話せていない・きっかけがない',
        suggest: 'family',
        weight: 2,
        reason: '無理のない範囲で家族と話すきっかけづくりをおすすめします。'
      },
      {
        value: 'solo',
        t: '今はひとりで整理したい',
        neutral: ['family'],
        reason: 'いまはご自身のペースで整理を進めている段階です。落ち着いたときに共有をご検討ください。'
      },
      {
        value: 'alone',
        t: '近くに頼れる家族がいない',
        suggest: 'family',
        weight: 2,
        soloSupport: true,
        reason: '身近に頼れるご家族がいない場合も、地域の公的窓口（地域包括支援センター等）とつながっておくと安心です。'
      },
      { value: 'skip', t: 'わからない・スキップ', skip: true }
    ]
  }
}
