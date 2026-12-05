import React from 'react';
import { Vibration } from 'react-native';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { HabitIconPickerModal } from '../../src/components/habits/HabitIconPickerModal';
import { AVAILABLE_ICONS } from '../../src/types/habit';

jest.mock('@expo/vector-icons/Ionicons', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => ReactActual.createElement(RNText, null, name),
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const SEARCH_PLACEHOLDER = 'ابحث عن أيقونة (ماء، كتاب، رياضة...)';
const tileLabel = (name: string) => `أيقونة ${name}`;

const renderPicker = (overrides: Partial<React.ComponentProps<typeof HabitIconPickerModal>> = {}) =>
  render(
    <HabitIconPickerModal
      visible
      selectedIcon="book-outline"
      selectedColor="#0D9488"
      onSelectIcon={jest.fn()}
      onClose={jest.fn()}
      {...overrides}
    />
  );

describe('HabitIconPickerModal search', () => {
  beforeEach(() => {
    jest.spyOn(Vibration, 'vibrate').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('shows every icon before a query is typed', () => {
    renderPicker();
    expect(screen.getAllByLabelText(/^أيقونة /)).toHaveLength(AVAILABLE_ICONS.length);
  });

  test('filters by Arabic keyword and restores the full grid when cleared', () => {
    renderPicker();
    const input = screen.getByPlaceholderText(SEARCH_PLACEHOLDER);

    fireEvent.changeText(input, 'ماء');
    expect(screen.getByLabelText(tileLabel('water-outline'))).toBeTruthy();
    expect(screen.queryByLabelText(tileLabel('book-outline'))).toBeNull();

    fireEvent.changeText(input, '');
    expect(screen.getAllByLabelText(/^أيقونة /)).toHaveLength(AVAILABLE_ICONS.length);
  });

  test('shows the empty state when nothing matches', () => {
    renderPicker();
    fireEvent.changeText(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), 'zzzz-no-such-icon');
    expect(screen.getByText('لم يتم العثور على أيقونات')).toBeTruthy();
    expect(screen.queryAllByLabelText(/^أيقونة /)).toHaveLength(0);
  });

  test('selecting a filtered icon reports it and closes the picker', () => {
    const onSelectIcon = jest.fn();
    const onClose = jest.fn();
    renderPicker({ onSelectIcon, onClose });

    fireEvent.changeText(screen.getByPlaceholderText(SEARCH_PLACEHOLDER), 'water');
    fireEvent.press(screen.getByLabelText(tileLabel('water-outline')));

    expect(onSelectIcon).toHaveBeenCalledWith('water-outline');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
