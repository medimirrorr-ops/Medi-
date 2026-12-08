import sharp from 'sharp';
await sharp('public/brand/mark.svg').resize(256).png().toFile('.probe/mark-test.png');
