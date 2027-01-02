import { describe, it, expect } from 'vitest'
import { CATEGORIES, SHAPES, shipCategory } from '../shipSilhouettes'

describe('shipCategory', () => {
  it('uses the vehicle type for ground vehicles, hover vehicles and boats', () => {
    expect(shipCategory('Anything', { name: 'GROUND' })).toBe('ground')
    expect(shipCategory('Anything', { name: 'GRAVLEV' })).toBe('hover')
    expect(shipCategory('Anything', 'VEHICLE_TYPE_BOAT')).toBe('boat')
  })

  it('finds the class by the ship name, also in record names', () => {
    const cases = {
      'Gladius': 'fighter',
      'AEGS_Gladius': 'fighter',
      'Aurora MR': 'fighter',
      'F7A Hornet Mk II': 'fighter',
      'Cutlass Black': 'heavy',
      'Hammerhead': 'heavy',
      'Freelancer MAX': 'cargo',
      'Hull C': 'cargo',
      'Prospector': 'industrial',
      'Reclaimer': 'industrial',
      'Constellation Andromeda': 'explorer',
      '890 Jump': 'explorer',
      '400i': 'explorer'
    }
    for (const [name, category] of Object.entries(cases)) expect(shipCategory(name, { name: 'SPACESHIP' }), name).toBe(category)
  })

  it('falls back to the neutral shape for unknown ships, empty names and unknown types', () => {
    expect(shipCategory('Totally Unknown Ship', { name: 'SPACESHIP' })).toBe('neutral')
    expect(shipCategory('', null)).toBe('neutral')
    expect(shipCategory(undefined, { name: 'UNSPECIFIED' })).toBe('neutral')
  })
})

describe('SHAPES', () => {
  it('has a closed drawing for every class, inside the 100 x 100 grid', () => {
    expect(CATEGORIES).toEqual(expect.arrayContaining(['fighter', 'heavy', 'cargo', 'industrial', 'explorer', 'ground', 'hover', 'boat', 'neutral']))
    for (const [category, path] of Object.entries(SHAPES)) {
      expect(path.trim().endsWith('Z'), category).toBe(true)
      const numbers = path.match(/-?\d+(\.\d+)?/g).map(Number)
      expect(Math.min(...numbers), category).toBeGreaterThanOrEqual(0)
      expect(Math.max(...numbers), category).toBeLessThanOrEqual(100)
    }
  })
})
