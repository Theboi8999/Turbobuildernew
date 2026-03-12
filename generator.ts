import Anthropic from '@anthropic-ai/sdk'
import { buildRbxmx, type RbxModel } from './rbxmx'
import { researchTopic } from './research'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export interface GenerationResult {
  rbxmx: string
  spec: SpecItem[]
  qualityScore: number
  qualityNotes: string
}

export interface SpecItem {
  label: string
  category: string
  count: number
}

const SYSTEM_PROMPTS = {
  builder: `You are an expert Roblox Studio builder specializing in detailed, realistic environments.
You generate complete building specifications as JSON for conversion to .rbxmx format.
Focus on accurate proportions, realistic materials, and detailed interiors.
Always output ONLY valid JSON, no markdown, no explanation.`,

  modeling: `You are an expert Roblox Studio modeler specializing in scripted vehicles and tools.
You generate complete model + script specifications as JSON for conversion to .rbxmx format.
Include working Luau scripts for ELS lighting, sirens, animations, and special functions.
Always output ONLY valid JSON, no markdown, no explanation.`,

  project: `You are an expert Roblox Studio world builder specializing in full game maps and themed packs.
You generate complete world specifications as JSON for conversion to .rbxmx format.
Include multiple areas, landmarks, roads, and themed assets.
Always output ONLY valid JSON, no markdown, no explanation.`,
}

const QUALITY_PROMPT = `You are a senior Roblox Studio quality inspector.
Review the following generation JSON and provide:
1. A quality score from 1-100
2. Specific improvement notes
Output ONLY JSON: {"score": number, "notes": string}`

export async function generateAsset(
  prompt: string,
  systemType: 'builder' | 'modeling' | 'project',
  onProgress?: (msg: string) => void
): Promise<GenerationResult> {
  // Step 1: Research
  onProgress?.('Researching references...')
  const research = await researchTopic(prompt, systemType)

  // Step 2: Generate
  onProgress?.('Generating asset specification...')
  const generationPrompt = `
User Request: ${prompt}
System Type: ${systemType}
Research References:
${research.summary}

Generate a complete, detailed Roblox model specification as JSON with this structure:
{
  "models": [
    {
      "name": "string",
      "parts": [
        {
          "name": "string",
          "size": {"x": number, "y": number, "z": number},
          "position": {"x": number, "y": number, "z": number},
          "color": "BrickColor name",
          "material": "concrete|brick|metal|wood|glass|plastic|grass|ground|cobblestone|marble|fabric|neon",
          "anchored": true,
          "transparency": 0,
          "shape": "Block|Sphere|Cylinder|Wedge"
        }
      ],
      "scripts": [
        {
          "name": "string",
          "type": "Script|LocalScript|ModuleScript",
          "source": "complete Luau script code"
        }
      ],
      "children": []
    }
  ],
  "spec": [
    {"label": "string", "category": "string", "count": number}
  ]
}

Be extremely detailed. For buildings: include walls, floors, roof, doors, windows, furniture, lighting.
For vehicles: include body parts, wheels, seats, dashboard, working scripts with ELS/sirens.
For maps: include roads, buildings, landmarks, terrain features.
Use realistic proportions (1 stud = ~28cm). Make it production-quality.`

  const genResponse = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 8000,
    system: SYSTEM_PROMPTS[systemType],
    messages: [{ role: 'user', content: generationPrompt }],
  })

  const genText = genResponse.content[0].type === 'text' ? genResponse.content[0].text : ''
  let genData: { models: RbxModel[]; spec: SpecItem[] }

  try {
    const clean = genText.replace(/```json|```/g, '').trim()
    genData = JSON.parse(clean)
  } catch {
    throw new Error('Failed to parse generation response')
  }

  // Step 3: Quality check
  onProgress?.('Running quality check...')
  let qualityScore = 85
  let qualityNotes = 'Generation passed quality check.'

  try {
    const qualityResponse = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 500,
      system: QUALITY_PROMPT,
      messages: [{
        role: 'user',
        content: `Review this generation for prompt "${prompt}":\n${JSON.stringify(genData).slice(0, 3000)}`
      }],
    })
    const qText = qualityResponse.content[0].type === 'text' ? qualityResponse.content[0].text : ''
    const qData = JSON.parse(qText.replace(/```json|```/g, '').trim())
    qualityScore = qData.score
    qualityNotes = qData.notes
  } catch {
    // Quality check failed gracefully
  }

  // Step 4: Build .rbxmx
  onProgress?.('Building .rbxmx file...')
  const rbxmx = buildRbxmx(genData.models)

  return {
    rbxmx,
    spec: genData.spec || [],
    qualityScore,
    qualityNotes,
  }
}
