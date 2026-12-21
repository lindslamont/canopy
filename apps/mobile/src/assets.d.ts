declare module '*.svg' {
  const markup: string;
  export default markup;
}

declare module '*.png' {
  const image: import('react-native').ImageSourcePropType;
  export default image;
}
