import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react-native';
import { HabitNotesSection } from '../../src/components/details/HabitNotesSection';
import type { Habit } from '../../src/types/habit';

jest.mock('@expo/vector-icons/Ionicons', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => ReactActual.createElement(RNText, null, name),
  };
});

jest.mock('../../src/services/draftService', () => ({
  getNoteDraft: jest.fn(async () => null),
  saveNoteDraft: jest.fn(async () => {}),
  deleteNoteDraft: jest.fn(async () => {}),
}));

const habit: Habit = {
  id: 'h1',
  name: 'قراءة',
  icon: 'book-outline',
  color: '#2A4B3A',
  frequency: 'daily',
  frequencyDays: [0, 1, 2, 3, 4, 5, 6],
  targetCount: 1,
  unit: 'مرة',
  isActive: true,
  createdAt: '2026-12-01T08:00:00.000Z',
};

describe('HabitNotesSection composer', () => {
  test('reports focus on the note field so the screen can scroll it above the keyboard', async () => {
    const onComposerFocus = jest.fn();
    render(
      <HabitNotesSection
        habit={habit}
        selectedDate="2026-12-04"
        allNotes={[]}
        onSaveNote={jest.fn(async () => {})}
        onDeleteNote={jest.fn(async () => {})}
        onComposerFocus={onComposerFocus}
      />
    );

    fireEvent.press(screen.getByLabelText('تدوين خاطرة أو ملاحظة لإنجاز اليوم'));
    const input = await screen.findByPlaceholderText(/ما الذي ساعدك/);
    fireEvent(input, 'focus');

    expect(onComposerFocus).toHaveBeenCalledTimes(1);
  });
});
