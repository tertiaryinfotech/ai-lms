// Trainer → Ed Tools … Virtual Tools (read only): the external tool links of the PHP sidebar (menu.phtml), grouped as it
// shows them. Each link opens a third-party site in a new tab; the admin reads no data from them. Generated from the PHP
// sidebar on 2026-12-28; regenerate if a link changes there.

export type ToolLink = { label: string; url: string };
export type ToolGroup = { id: string; label: string; tools: ToolLink[] };


export const TOOL_GROUPS: ToolGroup[] = [
  {
    "id": "ed-tools",
    "label": "Ed Tools",
    "tools": [
      {
        "label": "Ice Breaker",
        "url": "https://alfredang.github.io/ice-breaker/"
      },
      {
        "label": "Pinboard",
        "url": "https://alfredang.github.io/pinboard/"
      },
      {
        "label": "Break Timer",
        "url": "https://alfredang.github.io/musical-timer-countdown/"
      },
      {
        "label": "Word Cloud",
        "url": "https://alfredang.github.io/wordcloud/"
      },
      {
        "label": "Flash Cards",
        "url": "https://alfredang.github.io/flashcard/"
      },
      {
        "label": "Live Q&A",
        "url": "https://alfredang.github.io/live-qna/"
      },
      {
        "label": "Whiteboard",
        "url": "https://alfredang.github.io/whiteboard/"
      },
      {
        "label": "Padlet",
        "url": "https://alfredang.github.io/padlet/"
      },
      {
        "label": "Collaborative Note",
        "url": "https://alfredang.github.io/collabnote/"
      },
      {
        "label": "Collaborative Flow",
        "url": "https://alfredang.github.io/collabflow/"
      },
      {
        "label": "Collaborative Kanban",
        "url": "https://alfredang.github.io/kanban/"
      },
      {
        "label": "Live Poll",
        "url": "https://alfredang.github.io/livepoll/"
      },
      {
        "label": "MindMaps",
        "url": "https://alfredang.github.io/mindmapping/"
      },
      {
        "label": "Spinning Wheel",
        "url": "https://alfredang.github.io/spinning-wheel/"
      }
    ]
  },
  {
    "id": "project-mgt",
    "label": "Project Mgt Tools",
    "tools": [
      {
        "label": "RACI Matrix",
        "url": "https://alfredang.github.io/raci/"
      },
      {
        "label": "Digital/AI Transformation",
        "url": "https://alfredang.github.io/digitaltransformation/"
      },
      {
        "label": "Agile/Scrum",
        "url": "https://alfredang.github.io/scrum/"
      },
      {
        "label": "Design Thinking Studio",
        "url": "https://alfredang.github.io/designthinking/"
      },
      {
        "label": "BMC Studio",
        "url": "https://alfredang.github.io/bcm/"
      }
    ]
  },
  {
    "id": "six-sigma",
    "label": "Six Sigma Tools",
    "tools": [
      {
        "label": "5 Whys",
        "url": "https://alfredang.github.io/5whys/"
      },
      {
        "label": "Fishbone Diagram",
        "url": "https://alfredang.github.io/fishbone/"
      },
      {
        "label": "Pareto Chart",
        "url": "https://alfredang.github.io/paretochart/"
      },
      {
        "label": "System Thinking",
        "url": "https://alfredang.github.io/systemloop/"
      },
      {
        "label": "SIPOC",
        "url": "https://alfredang.github.io/sipoc/"
      }
    ]
  },
  {
    "id": "cyber-security",
    "label": "Cyber Security Tools",
    "tools": [
      {
        "label": "Cyber Labs",
        "url": "https://alfredang.github.io/cybersecuritysimulator/"
      },
      {
        "label": "Ethical Hacking Labs",
        "url": "https://alfredang.github.io/ethnicalhacking/"
      },
      {
        "label": "Pentest Labs",
        "url": "https://pentest-fauxbank.vercel.app/"
      },
      {
        "label": "Cryptography",
        "url": "https://alfredang.github.io/cryptography-toolkit/"
      }
    ]
  },
  {
    "id": "networking",
    "label": "Networking Tools",
    "tools": [
      {
        "label": "IP Calculator",
        "url": "https://alfredang.github.io/ipcalculator/"
      },
      {
        "label": "PCAP Analyzer",
        "url": "https://alfredang.github.io/pcapanalyzer/"
      },
      {
        "label": "Regex Generator",
        "url": "https://alfredang.github.io/regexgenerator/"
      }
    ]
  },
  {
    "id": "finance-tools",
    "label": "Finance Tools",
    "tools": [
      {
        "label": "Tax Calculator",
        "url": "https://alfredang.github.io/novataxsg/"
      },
      {
        "label": "Financial Planning & Analysis",
        "url": "https://alfredang.github.io/novafinance/"
      },
      {
        "label": "Financial Ratio Calculators",
        "url": "https://alfredang.github.io/novafinancialratiocalculator/"
      }
    ]
  },
  {
    "id": "hr-tools",
    "label": "HR Tools",
    "tools": [
      {
        "label": "HR Recruitment",
        "url": "https://alfredang.github.io/hr-recruitment/"
      },
      {
        "label": "AI Interviewing",
        "url": "https://alfredang.github.io/AIInterviewing/"
      },
      {
        "label": "AI Job Coaching",
        "url": "https://alfredang.github.io/AICoaching/"
      },
      {
        "label": "MBTI",
        "url": "https://alfredang.github.io/mbti/#landing"
      }
    ]
  },
  {
    "id": "data-analytics",
    "label": "Data Analytics Tools",
    "tools": [
      {
        "label": "Pivot Visualization",
        "url": "https://alfredang.github.io/novapivot/"
      },
      {
        "label": "Anomaly Detection",
        "url": "https://alfredang.github.io/anamolydetection2/"
      },
      {
        "label": "Mock Data Generator",
        "url": "https://alfredang.github.io/mockdatagen/"
      }
    ]
  },
  {
    "id": "ml-tools",
    "label": "ML Tools",
    "tools": [
      {
        "label": "Classification",
        "url": "https://ml-classification-888.streamlit.app/"
      },
      {
        "label": "Clustering",
        "url": "https://mlclustering-888.streamlit.app/"
      }
    ]
  },
  {
    "id": "statistical",
    "label": "Statistical Tools",
    "tools": [
      {
        "label": "Descriptive",
        "url": "https://alfredang.github.io/novastats/#/descriptive"
      },
      {
        "label": "Correlation",
        "url": "https://alfredang.github.io/novastats/#/correlation"
      },
      {
        "label": "Regression",
        "url": "https://alfredang.github.io/novastats/#/regression"
      },
      {
        "label": "Hypothesis",
        "url": "https://alfredang.github.io/novastats/#/hypothesis"
      },
      {
        "label": "Chi-Square",
        "url": "https://alfredang.github.io/novastats/#/chi-square"
      },
      {
        "label": "ANOVA",
        "url": "https://alfredang.github.io/novastats/#/anova"
      }
    ]
  },
  {
    "id": "doe",
    "label": "DOE Tools",
    "tools": [
      {
        "label": "Full Factorial",
        "url": "https://alfredang.github.io/novadoe/#full-factorial"
      },
      {
        "label": "Fractional Factorial",
        "url": "https://alfredang.github.io/novadoe/#fractional-factorial"
      },
      {
        "label": "Taguchi",
        "url": "https://alfredang.github.io/novadoe/#taguchi"
      },
      {
        "label": "Central Composite",
        "url": "https://alfredang.github.io/novadoe/#central-composite"
      },
      {
        "label": "Box-Behnken",
        "url": "https://alfredang.github.io/novadoe/#box-behnken"
      },
      {
        "label": "Plackett-Burman",
        "url": "https://alfredang.github.io/novadoe/#plackett-burman"
      },
      {
        "label": "Latin Square",
        "url": "https://alfredang.github.io/novadoe/#latin-square"
      },
      {
        "label": "Response Surface",
        "url": "https://alfredang.github.io/novadoe/#response-surface"
      }
    ]
  },
  {
    "id": "spc",
    "label": "SPC Tools",
    "tools": [
      {
        "label": "c Chart",
        "url": "https://alfredang.github.io/novaspc/#c-chart"
      },
      {
        "label": "u Chart",
        "url": "https://alfredang.github.io/novaspc/#u-chart"
      },
      {
        "label": "np Chart",
        "url": "https://alfredang.github.io/novaspc/#np-chart"
      },
      {
        "label": "p Chart",
        "url": "https://alfredang.github.io/novaspc/#p-chart"
      },
      {
        "label": "X-mR Chart",
        "url": "https://alfredang.github.io/novaspc/#x-mr-chart"
      },
      {
        "label": "X̄-R Chart",
        "url": "https://alfredang.github.io/novaspc/#xbar-r-chart"
      },
      {
        "label": "X̄-s Chart",
        "url": "https://alfredang.github.io/novaspc/#xbar-s-chart"
      },
      {
        "label": "Distribution",
        "url": "https://alfredang.github.io/novaspc/#distribution"
      },
      {
        "label": "Process Capability",
        "url": "https://alfredang.github.io/novaspc/#process-capability"
      }
    ]
  },
  {
    "id": "sustainability",
    "label": "Sustainability Tools",
    "tools": [
      {
        "label": "Carbon Footprint Calculator",
        "url": "https://alfredang.github.io/sgcarboncalculator/"
      }
    ]
  },
  {
    "id": "blockchain",
    "label": "Blockchain Tools",
    "tools": [
      {
        "label": "Certify NFT",
        "url": "https://alfredang.github.io/certifynft/"
      }
    ]
  },
  {
    "id": "quantum",
    "label": "Quantum Tools",
    "tools": [
      {
        "label": "Quantum Labs",
        "url": "https://alfredang.github.io/quantumlabs/"
      },
      {
        "label": "IBM Composer",
        "url": "https://quantum.cloud.ibm.com/composer"
      },
      {
        "label": "Quantum Programming Studio",
        "url": "https://quantum-circuit.com/"
      }
    ]
  },
  {
    "id": "genai",
    "label": "GenAI Tools",
    "tools": [
      {
        "label": "ChatGPT",
        "url": "https://chatgpt.com/"
      },
      {
        "label": "Gemini",
        "url": "https://gemini.google.com/app"
      },
      {
        "label": "Claude",
        "url": "https://claude.ai/new"
      },
      {
        "label": "Grok",
        "url": "https://grok.com/"
      },
      {
        "label": "DeepSeek",
        "url": "https://chat.deepseek.com/"
      },
      {
        "label": "Perplexity",
        "url": "https://www.perplexity.ai/"
      },
      {
        "label": "Firefly",
        "url": "https://firefly.adobe.com/"
      },
      {
        "label": "Microsoft Designer",
        "url": "https://designer.microsoft.com/"
      },
      {
        "label": "Leonardo",
        "url": "https://app.leonardo.ai/"
      },
      {
        "label": "Kling",
        "url": "https://kling.ai/"
      },
      {
        "label": "Invideo",
        "url": "https://invideo.io/"
      },
      {
        "label": "Veed",
        "url": "https://www.veed.io/"
      },
      {
        "label": "Descript",
        "url": "https://www.descript.com/"
      },
      {
        "label": "Suno",
        "url": "https://suno.com/"
      },
      {
        "label": "Gamma",
        "url": "https://gamma.app/"
      },
      {
        "label": "NotebookLM",
        "url": "https://notebooklm.google/"
      },
      {
        "label": "Napkin",
        "url": "https://www.napkin.ai/"
      },
      {
        "label": "Figma",
        "url": "https://www.figma.com/make/"
      },
      {
        "label": "Stitch",
        "url": "https://stitch.withgoogle.com/"
      }
    ]
  },
  {
    "id": "agentic-ai",
    "label": "Agentic AI Tools",
    "tools": [
      {
        "label": "AgentX",
        "url": "https://www.agentx.so/"
      },
      {
        "label": "Relevance AI",
        "url": "https://relevanceai.com/"
      },
      {
        "label": "n8n",
        "url": "https://n8n.io/"
      },
      {
        "label": "Langflow",
        "url": "https://www.langflow.org/"
      },
      {
        "label": "Flowise",
        "url": "https://flowiseai.com/"
      },
      {
        "label": "ElevenLabs",
        "url": "https://elevenlabs.io/"
      },
      {
        "label": "Retell AI",
        "url": "https://www.retellai.com/"
      },
      {
        "label": "Vapi",
        "url": "https://vapi.ai/"
      },
      {
        "label": "HeyGen",
        "url": "https://www.heygen.com/"
      },
      {
        "label": "Synthesia",
        "url": "https://www.synthesia.io/"
      }
    ]
  },
  {
    "id": "virtual-tools",
    "label": "Virtual Tools",
    "tools": [
      {
        "label": "Google Meet",
        "url": "https://meet.google.com/landing"
      },
      {
        "label": "Microsoft Teams",
        "url": "https://www.microsoft.com/en-sg/microsoft-teams/log-in"
      },
      {
        "label": "Zoom",
        "url": "https://www.zoom.com/"
      }
    ]
  }
];
