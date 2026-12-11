export type DirectorySection = 'refunds' | 'customers' | 'users' | 'subscribers';

export function isDirectorySection(value: string): value is DirectorySection {
  return value === 'refunds' || value === 'customers' || value === 'users' || value === 'subscribers';
}
