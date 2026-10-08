/**
 * GalaxyCut AI — Style DNA Engine (Reverse Engineering & Style Transfer)
 */

import { StyleDnaMetrics } from './types';

export const DEFAULT_STYLE_PRESETS: StyleDnaMetrics[] = [
  {
    id: 'dna_fast_retention',
    styleName: 'Viral Fast Pacing (MrBeast / Hormozi Style)',
    sourceType: 'custom_preset',
    dateCreated: '2026-10-08',
    pacing: {
      targetAvgShotDurationSec: 2.1,
      silenceCutoffThresholdSec: 0.35,
      jumpCutFrequencyPercent: 45,
      zoomInIntervalSec: 6.0,
      zoomScaleDefault: 1.25,
    },
    soundDesign: {
      backgroundMusicLufs: -24,
      voiceDuckingAttenuationDb: -14,
      sfxTriggers: {
        on_topic_change: 'whoosh_fast',
        on_keyword_pop: 'pop_bubble',
        on_question: 'boom_impact',
      },
    },
    subtitles: {
      enabled: true,
      presetId: 'amarelao',
      fontFamily: 'Montserrat',
      fontSizePercent: 8.5,
      textTransform: 'uppercase',
      wordsPerScreen: 2,
      colors: {
        textPrimary: '#FFFFFF',
        highlightKeyword: '#FFE600',
        strokeColor: '#000000',
        strokeWidth: 6,
      },
      highlightAnimation: 'scale_pop',
    },
    motionGraphics: {
      defaultTheme: 'neon_purple_cyan',
      primaryColor: '#A855F7',
      secondaryColor: '#06B6D4',
      transitionDefault: 'zoom_punch',
    },
    creatorIntentRules: [
      'Prender a atenção nos primeiros 3 segundos com gancho visual',
      'Nunca permitir mais de 3.5 segundos sem estímulo sonoro ou visual',
      'Destacar em amarelo palavras sobre números, dinheiro e verbos fortes',
    ],
  },
  {
    id: 'dna_educational_balanced',
    styleName: 'Documentário & Aula Explicativa',
    sourceType: 'custom_preset',
    dateCreated: '2026-10-08',
    pacing: {
      targetAvgShotDurationSec: 4.5,
      silenceCutoffThresholdSec: 0.6,
      jumpCutFrequencyPercent: 15,
      zoomInIntervalSec: 12.0,
      zoomScaleDefault: 1.15,
    },
    soundDesign: {
      backgroundMusicLufs: -26,
      voiceDuckingAttenuationDb: -12,
      sfxTriggers: {
        on_topic_change: 'ding_bell',
        on_keyword_pop: 'mouse_click',
      },
    },
    subtitles: {
      enabled: true,
      presetId: 'clean_box',
      fontFamily: 'Inter',
      fontSizePercent: 6.5,
      textTransform: 'none',
      wordsPerScreen: 4,
      colors: {
        textPrimary: '#FFFFFF',
        highlightKeyword: '#38BDF8',
        strokeColor: '#000000',
        strokeWidth: 3,
      },
      highlightAnimation: 'glow',
    },
    motionGraphics: {
      defaultTheme: 'minimal_slate',
      primaryColor: '#38BDF8',
      secondaryColor: '#818CF8',
      transitionDefault: 'crossfade_300ms',
    },
    creatorIntentRules: [
      'Ritmo cadenciado para facilitar absorção do conteúdo',
      'Uso de gráficos de linha e barras com dados precisos',
      'Música de fundo acústica e suave sem sobrepor a voz',
    ],
  },
];

export class StyleDnaEngine {
  private readonly storageKey = 'galaxycut_saved_styles';

  public getAllStyles(): StyleDnaMetrics[] {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return DEFAULT_STYLE_PRESETS;
    let custom: StyleDnaMetrics[] = [];
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        custom = JSON.parse(raw);
      }
    } catch {
      custom = [];
    }
    return [...DEFAULT_STYLE_PRESETS, ...custom];
  }

  public saveStyle(style: StyleDnaMetrics): void {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
    try {
      const all = this.getAllStyles().filter((s) => s.id !== style.id && s.sourceType !== 'custom_preset');
      all.push(style);
      localStorage.setItem(this.storageKey, JSON.stringify(all));
    } catch {
      /* noop */
    }
  }

  public extractDnaFromProject(
    styleName: string,
    creatorNotes: string[],
    clipsCount: number,
    totalDurationSec: number,
    appliedPreset: string
  ): StyleDnaMetrics {
    const avgDuration = clipsCount > 0 ? totalDurationSec / clipsCount : 2.5;
    const isSubtitlesEnabled = appliedPreset !== 'none' && appliedPreset !== '';

    const newStyle: StyleDnaMetrics = {
      id: `dna_${Date.now()}`,
      styleName,
      sourceType: 'user_created',
      dateCreated: new Date().toISOString().split('T')[0],
      pacing: {
        targetAvgShotDurationSec: Math.round(avgDuration * 10) / 10,
        silenceCutoffThresholdSec: 0.35,
        jumpCutFrequencyPercent: 30,
        zoomInIntervalSec: 7.0,
        zoomScaleDefault: 1.2,
      },
      soundDesign: {
        backgroundMusicLufs: -24,
        voiceDuckingAttenuationDb: -14,
        sfxTriggers: {
          on_topic_change: 'whoosh_fast',
          on_keyword_pop: 'pop_bubble',
        },
      },
      subtitles: {
        enabled: isSubtitlesEnabled,
        presetId: isSubtitlesEnabled ? appliedPreset || 'amarelao' : undefined,
        fontFamily: 'Montserrat',
        fontSizePercent: 8.0,
        textTransform: 'uppercase',
        wordsPerScreen: 2,
        colors: {
          textPrimary: '#FFFFFF',
          highlightKeyword: '#FFE600',
          strokeColor: '#000000',
          strokeWidth: 5,
        },
        highlightAnimation: 'scale_pop',
      },
      motionGraphics: {
        defaultTheme: 'neon_purple_cyan',
        primaryColor: '#A855F7',
        secondaryColor: '#06B6D4',
        transitionDefault: 'zoom_punch',
      },
      creatorIntentRules: creatorNotes.length > 0 ? creatorNotes : ['Edição personalizada pelo usuário'],
    };

    this.saveStyle(newStyle);
    return newStyle;
  }
}

export const styleDnaEngine = new StyleDnaEngine();
