import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { translations } from '../src/translations';

jest.setTimeout(30000);

jest.mock('../src/context/ThemeContext', () => ({
  useTheme: () => ({
    isDark: false,
    colors: {
      primary: '#5B4FFF',
      background: '#FFFFFF',
      cardColor: '#FFFFFF',
      borderColor: '#E5E7EB',
      textColor: '#111827',
      subtextColor: '#6B7280',
    },
  }),
}));

jest.mock('../src/context/LanguageContext', () => {
  const { translations: dict } = require('../src/translations');
  return {
    useLanguage: () => ({
      language: 'en',
      t: (key: string) => dict.en[key] ?? key,
    }),
  };
});

jest.mock('react-native-vector-icons/Ionicons', () => 'Icon');

import JeepLayout from '../src/components/JeepLayout';

function collectText(tree: ReactTestRenderer.ReactTestRenderer): string[] {
  return tree.root
    .findAll(node => typeof node.children?.[0] === 'string' && String(node.type) === 'Text')
    .map(node => node.children.join(''));
}

function getSeatButtons(tree: ReactTestRenderer.ReactTestRenderer) {
  const seen = new Set<string>();
  return tree.root.findAll(node => {
    const id = node.props?.testID;
    if (typeof id === 'string' && id.startsWith('seat-') && typeof node.props?.onPress === 'function') {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }
    return false;
  });
}

describe('JeepLayout & ride status translations', () => {
  test('translations include available, pending, completed, cancelled, and driver block labels in en and hi', () => {
    const requiredKeys = [
      'requests.available',
      'requests.pending',
      'requests.completed',
      'requests.cancelled',
      'jeep.blocked',
      'jeep.doubleTapToBlock',
    ] as const;

    for (const key of requiredKeys) {
      expect(translations.en[key]).toBeTruthy();
      expect(translations.hi[key]).toBeTruthy();
    }
  });

  test('passenger selection mode keeps TAP TO RESERVE SEAT and SELECTED label', async () => {
    const onSeatPress = jest.fn();
    let tree!: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <JeepLayout
          selectedSeats={[1]}
          takenSeats={[2]}
          onSeatPress={onSeatPress}
          totalSeats={4}
          layoutType="sedan"
        />,
      );
    });

    const texts = collectText(tree);
    expect(texts).toContain('1 SELECTED');
    expect(texts).toContain('TAP TO RESERVE SEAT');
    expect(texts).not.toContain('DOUBLE TAP SEAT TO BLOCK / UNBLOCK');

    const seatButtons = getSeatButtons(tree);
    expect(seatButtons).toHaveLength(4);

    await ReactTestRenderer.act(async () => {
      seatButtons[0].props.onPress(); // seat 1 (free)
      seatButtons[1].props.onPress(); // seat 2 (taken)
    });

    expect(onSeatPress).toHaveBeenCalledTimes(1);
    expect(onSeatPress).toHaveBeenCalledWith(1);
  });

  test('driver blocking mode shows BLOCKED header, allows double-tap blocking and unblocking, and guards booked seats', async () => {
    const onSeatDoublePress = jest.fn();
    let tree!: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <JeepLayout
          interactive={true}
          onSeatDoublePress={onSeatDoublePress}
          takenSeats={[2, 3]}
          manualBlockedSeats={[3]}
          totalSeats={4}
          layoutType="sedan"
        />,
      );
    });

    const texts = collectText(tree);
    expect(texts).toContain('1 BLOCKED');
    expect(texts).toContain('DOUBLE TAP SEAT TO BLOCK / UNBLOCK');
    expect(texts).not.toContain('TAP TO RESERVE SEAT');
    expect(texts).not.toContain('0 SELECTED');

    const seatButtons = getSeatButtons(tree);
    expect(seatButtons).toHaveLength(4);

    // Double tap seat 1 (free) -> triggers block
    await ReactTestRenderer.act(async () => {
      seatButtons[0].props.onPress();
      seatButtons[0].props.onPress();
    });
    expect(onSeatDoublePress).toHaveBeenCalledWith(1);

    // Double tap seat 2 (passenger-booked, not in manualBlockedSeats) -> blocked/ignored
    await ReactTestRenderer.act(async () => {
      seatButtons[1].props.onPress();
      seatButtons[1].props.onPress();
    });
    expect(onSeatDoublePress).toHaveBeenCalledTimes(1);

    // Double tap seat 3 (manually blocked) -> triggers unblock
    await ReactTestRenderer.act(async () => {
      seatButtons[2].props.onPress();
      seatButtons[2].props.onPress();
    });
    expect(onSeatDoublePress).toHaveBeenCalledTimes(2);
    expect(onSeatDoublePress).toHaveBeenLastCalledWith(3);
  });

  test('driver blocking mode supports explicit isDriverMode prop and ignores slow (>450ms) taps', async () => {
    const onSeatDoublePress = jest.fn();
    const nowSpy = jest.spyOn(Date, 'now');
    nowSpy.mockReturnValueOnce(1000).mockReturnValueOnce(1600).mockReturnValueOnce(1800);

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <JeepLayout
          interactive={true}
          isDriverMode={true}
          onSeatDoublePress={onSeatDoublePress}
          takenSeats={[]}
          manualBlockedSeats={[]}
          totalSeats={4}
          layoutType="sedan"
        />,
      );
    });

    const seatButtons = getSeatButtons(tree);
    expect(seatButtons).toHaveLength(4);

    // 1st tap at 1000ms, 2nd tap at 1600ms (>450ms apart) -> should NOT fire
    await ReactTestRenderer.act(async () => {
      seatButtons[0].props.onPress();
      seatButtons[0].props.onPress();
    });
    expect(onSeatDoublePress).not.toHaveBeenCalled();

    // 3rd tap at 1800ms (200ms after 1600ms) -> fires once
    await ReactTestRenderer.act(async () => {
      seatButtons[0].props.onPress();
    });
    expect(onSeatDoublePress).toHaveBeenCalledTimes(1);
    expect(onSeatDoublePress).toHaveBeenCalledWith(1);

    nowSpy.mockRestore();
  });
});
