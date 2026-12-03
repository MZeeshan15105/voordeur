import { SETTINGS } from './settings.js?v=2612031800';
// All colours in one place. Route and accents use Scoober orange (#FE8000),
// measured from Scoober screenshots; panels use Scoober charcoal (#2B2A28).
export const THEME = {
  day: {
    land: '#EEECE8', grass: '#D6E6C8', water: '#A9CBE6', waterLine: '#8FB6D6',
    yard: '#E6E3DD', bare: '#E4DFD6',
    road: '#FFFFFF', roadEdge: '#D5D9DE', brick: '#F6F3EE',
    cycle: '#F2B8AA', foot: '#F3F1ED', kerb: '#D9D5CE', parking: '#EDEAE4', bump: '#E2DED7',
    bridge: '#F1EFEB', wall: '#CFCAC2',
    building: SETTINGS.darkerDayBuildings ? '#D9D3C9' : '#F4F1EC', buildingTop: '#E3DED6', // switch in js/settings.js
    dest: '#C9E8D4', destFloor: '#1E8E4E', destEdge: '#1E8E4E',
    houseNo: '#5B636B', label: '#33404C', labelHalo: '#FFFFFF', poi: '#6B747D',
    route: '#FE8000', routeCase: '#FFFFFF', routeDone: '#AFC6E6',
    pickup: '#FE8000', drop: '#2E9E5B'
  },
  night: {
    land: '#141C25', grass: '#1E3128', water: '#1B3550', waterLine: '#244469',
    yard: '#1A232D', bare: '#1C252F',
    road: '#2B3642', roadEdge: '#1A222B', brick: '#2A333E',
    cycle: '#6A3D39', foot: '#222C37', kerb: '#2E3946', parking: '#232D38', bump: '#303A45',
    bridge: '#2A3440', wall: '#34404C',
    building: '#3A4656', buildingTop: '#2D3846',
    dest: '#24563C', destFloor: '#3CC47A', destEdge: '#3CC47A',
    houseNo: '#8B97A4', label: '#D6DEE6', labelHalo: '#141C25', poi: '#9AA7B4',
    route: '#FE8000', routeCase: '#2B2A28', routeDone: '#2A4A72',
    pickup: '#F0A050', drop: '#3CC47A'
  }
};
