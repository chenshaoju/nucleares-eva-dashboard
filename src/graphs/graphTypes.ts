import type { RGBColor, HSLColor } from 'd3-color';

// Pure types and enums shared by the graph components and the telemetry
// mapping. Keeping them out of the TSX module lets non-JSX consumers (and
// Vitest, which runs with the Node environment) import them directly.

export type HistoryDataPoint = {
    secondsSinceStart: number;
    data: number;
    data2?: number; // second data point for overlayed line graph or stacked bar graph
    data3?: number;
    data4?: number;
}

export type ColorOptions = {
    mainColor: RGBColor | HSLColor;
    secondaryColor?: RGBColor | HSLColor;
    tertiaryColor?: RGBColor | HSLColor;
    quaternaryColor?: RGBColor | HSLColor;
}

export enum SecondaryGraphType {
    None = 'none',
    Line = 'line', // overlayed line graph
    StackedBar = 'stacked-bar', // stacked bar graph
}

export enum SecondaryAxisSource {
    None = 'none',
    data2 = 'data2', // use data2 for secondary axis
    data3 = 'data3', // use data3 for secondary axis
    data4 = 'data4', // use data4 for secondary axis
}
