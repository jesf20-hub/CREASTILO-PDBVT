import { render, screen } from '@testing-library/react';
import { TableSkeleton, CardSkeleton } from './Skeleton';
import { describe, it, expect } from 'vitest';

describe('Skeleton components', () => {
  it('renders TableSkeleton', () => {
    const { container } = render(<TableSkeleton rows={3} cols={4} />);
    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(1);
  });

  it('renders CardSkeleton', () => {
    const { container } = render(<CardSkeleton count={2} />);
    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(1);
  });
});
