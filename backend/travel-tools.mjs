export const name = 'travel-tools'
export const inject = ['tools']

const destinations = {
  杭州: { lodging: 260, meals: 80, transport: 30, admission: 40, highlights: '西湖、浙江省博物馆（之江馆）' },
  成都: { lodging: 230, meals: 80, transport: 25, admission: 60, highlights: '宽窄巷子、成都大熊猫繁育研究基地' },
}

const money = { type: 'integer', minimum: 0, maximum: 1_000_000 }
const output = {
  schema: { type: 'object', additionalProperties: true },
  render(_arguments, value) {
    return [{ type: 'text', text: JSON.stringify(value) }]
  },
}

export function apply(ctx) {
  ctx.tools.register({
    name: 'lookup_destination',
    description: '查询杭州或成都的离线行程数据。单位为人民币，食宿和交通为单人参考价。费用为演示数据。',
    parameters: {
      type: 'object',
      properties: { city: { type: 'string', enum: ['杭州', '成都'] } },
      required: ['city'],
      additionalProperties: false,
    },
    output,
    async execute({ city }) {
      const { lodging, meals, transport, admission, highlights } = destinations[city]
      return {
        '目的地': city, '住宿 / 晚': lodging, '餐饮 / 天': meals,
        '市内交通 / 天': transport, '景点预留': admission, '参考景点': highlights,
      }
    },
  })

  ctx.tools.register({
    name: 'calculate_budget',
    description: '按住宿晚数、餐饮与市内交通天数计算单人总费用及预算余额。价格单位为人民币。',
    parameters: {
      type: 'object',
      properties: {
        budget: money,
        days: { type: 'integer', minimum: 1, maximum: 365 },
        nights: { type: 'integer', minimum: 0, maximum: 365 },
        lodging: money,
        meals: money,
        transport: money,
        admission: money,
      },
      required: ['budget', 'days', 'nights', 'lodging', 'meals', 'transport', 'admission'],
      additionalProperties: false,
    },
    output,
    async execute({ budget, days, nights, lodging, meals, transport, admission }) {
      const total = lodging * nights + (meals + transport) * days + admission
      return { '预算': budget, '预计支出': total, '剩余预算': budget - total, '单位': '人民币元' }
    },
  })
}
