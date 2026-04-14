import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import Groq from 'groq-sdk'
import { ProxyAgent, fetch } from 'undici'

dotenv.config()

const app = express()
const port = process.env.PORT || 3000
const proxyUrl = process.env.PROXY_URL

app.use(cors())
app.use(express.json())

let client

if (proxyUrl) {
  const proxyAgent = new ProxyAgent(proxyUrl)

  client = new Groq({
    apiKey: process.env.GROQ_API_KEY,
    fetch: (url, options = {}) => {
      return fetch(url, {
        ...options,
        dispatcher: proxyAgent
      })
    }
  })

  console.log(`Groq client is using proxy: ${proxyUrl}`)
} else {
  client = new Groq({
    apiKey: process.env.GROQ_API_KEY
  })

  console.log('Groq client is using direct connection')
}

app.get('/', (req, res) => {
  res.json({
    ok: true,
    message: 'soil-ai-server is running',
    proxy: proxyUrl || 'not set'
  })
})

app.post('/api/soil-diagnosis', async (req, res) => {
  try {
    const {
      area = '',
      crop = '',
      norfloxacin = '',
      soilMoisture = '',
      currentPh = '',
      currentTemp = '',
      envHumidity = '',
      budget = ''
    } = req.body || {}

    if (!area || !crop || norfloxacin === '') {
      return res.status(400).json({
        success: false,
        message: '缺少必要字段：area、crop、norfloxacin'
      })
    }

    const prompt = `
你是一名“绿壤医生”土壤健康管理平台的农业污染修复助手。
请基于以下检测信息，输出一份简洁、专业、适合展示在小程序中的诊断结果。

【检测信息】
- 地块面积：${area} 亩
- 作物类型：${crop}
- 诺氟沙星浓度：${norfloxacin} μg/kg
- 土壤含水量：${soilMoisture || '未提供'} %
- pH 值：${currentPh || '未提供'}
- 当前气温：${currentTemp || '未提供'} ℃
- 环境湿度：${envHumidity || '未提供'} %
- 预算偏好：${budget || '未提供'}

请严格输出 JSON，不要输出 markdown，不要输出解释文字。
JSON 格式如下：
{
  "riskLevel": "低风险/中风险/高风险",
  "thresholdCompare": "一句话描述污染物浓度与阈值对比",
  "necessity": "一句话描述修复必要性建议",
  "recommendedProduct": "推荐修复剂型号",
  "dosage": "推荐施用量",
  "applyMethod": "推荐施用方式",
  "serviceLevel": "初级服务/中级服务/高级VIP服务",
  "summary": "一段80字以内总结"
}
`

    const completion = await client.chat.completions.create({
      model: 'llama-3.1-8b-instant',
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            '你是农业土壤修复智能助手，输出必须严谨、简洁、结构化，并且严格返回 JSON。'
        },
        {
          role: 'user',
          content: prompt
        }
      ]
    })

    const content = completion.choices?.[0]?.message?.content || '{}'

    let parsed
    try {
      parsed = JSON.parse(content)
    } catch {
      parsed = {
        riskLevel: '中风险',
        thresholdCompare: `诺氟沙星浓度 ${norfloxacin} μg/kg 高于安全参考范围，存在一定污染风险。`,
        necessity: '建议尽快开展人工复核，并启动基础修复与治理。',
        recommendedProduct: '地净标准修复包',
        dosage: '1.5 kg/㎡',
        applyMethod: '机械抛撒 + 深翻 25-30 cm + 保墒管理',
        serviceLevel: '中级服务',
        summary: '建议尽快开展系统诊断与修复方案匹配。'
      }
    }

    return res.json({
      success: true,
      data: parsed
    })
  } catch (error) {
    console.error('soil-diagnosis error:', error)

    return res.status(500).json({
      success: false,
      message: '模型分析失败',
      error: error?.message || 'unknown error'
    })
  }
})

app.listen(port, () => {
  console.log(`soil-ai-server listening on http://localhost:${port}`)
})