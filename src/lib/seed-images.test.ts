// Unit tests for stored plans' pictures. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { migratePlans, museumImage, trailImage } from './seed-images.ts'

test('the demo photos are served by Gonna itself', () => {
  assert.equal(museumImage, '/demo/museum.jpg')
  assert.equal(trailImage, '/demo/trail.jpg')
})

test('demo data stored with the old Unsplash photos moves to the copies', () => {
  const old = (image: string) => ({ id: 'sfmoma', image })
  const [museum, trail, stock, own, none] = migratePlans([
    old(
      'https://images.unsplash.com/photo-1784588546615-23063accd909?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=82&w=500',
    ),
    old(
      'https://images.unsplash.com/photo-1704243439933-df9281fb0e80?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=82&w=500',
    ),
    old('https://images.unsplash.com/photo-123-stock'),
    old('data:image/jpeg;base64,AAAA'),
    old(''),
  ])
  assert.equal(museum.image, museumImage)
  assert.equal(trail.image, trailImage)
  assert.equal(stock.image, '', 'any other remote photo still becomes the link icon')
  assert.equal(own.image, 'data:image/jpeg;base64,AAAA')
  assert.equal(none.image, '')
})
