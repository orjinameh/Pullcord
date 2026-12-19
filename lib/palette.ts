export type HueName = 'vault' | 'coral' | 'teal' | 'amber' | 'slate' | 'white' | 'ink';

export interface HueTones {
  top: string;
  left: string;
  right: string;
  front: string;
  back: string;
  rim: string;
  accent: string;
  text: string;
}

export const HUE_PALETTE: Record<HueName, HueTones> = {
  vault: {
    top: '#6E82BC',
    left: '#4B5E94',
    right: '#29375F',
    front: '#3B4B7A',
    back: '#253154',
    rim: '#1F2A48',
    accent: '#8FA4DE',
    text: '#FFFFFF',
  },
  coral: {
    top: '#FF8C7E',
    left: '#FF5A47',
    right: '#C63525',
    front: '#FF5A47',
    back: '#A92A1D',
    rim: '#9E261A',
    accent: '#FFC0B8',
    text: '#FFFFFF',
  },
  teal: {
    top: '#52D9C7',
    left: '#10B5A0',
    right: '#097B6D',
    front: '#10B5A0',
    back: '#076156',
    rim: '#065A4F',
    accent: '#9AF0E4',
    text: '#FFFFFF',
  },
  amber: {
    top: '#FFCC66',
    left: '#F5A524',
    right: '#B97507',
    front: '#F5A524',
    back: '#945D04',
    rim: '#8F5A04',
    accent: '#FFE5A8',
    text: '#0E1B33',
  },
  slate: {
    top: '#F1F5FA',
    left: '#CFD9E6',
    right: '#98ABC2',
    front: '#B6C5D8',
    back: '#7D92AC',
    rim: '#768BA6',
    accent: '#FFFFFF',
    text: '#0E1B33',
  },
  white: {
    top: '#FFFFFF',
    left: '#EDF2F7',
    right: '#C8D4E3',
    front: '#F8FAFC',
    back: '#CBD5E1',
    rim: '#B7C5D6',
    accent: '#FFFFFF',
    text: '#0E1B33',
  },
  ink: {
    top: '#2C4066',
    left: '#1A2945',
    right: '#0B1528',
    front: '#0E1B33',
    back: '#070D19',
    rim: '#070D19',
    accent: '#465D88',
    text: '#FFFFFF',
  },
};

export const INK_HEX = '#0E1B33';
export const MIST_HEX = '#EEF3F8';
