/// <reference path="../pb_data/types.d.ts" />

// Place kinds: what a place is (a building or outdoor area, a floor, a room, or a cupboard/storage
// spot). Optional: a place without a kind is classified from its shape as before (no sub-places
// means a storage spot, only storage spots inside means a room). Set explicitly, it fixes the cases
// the shape gets wrong, like an empty room counting as a spot.
migrate((app) => {
  const places = app.findCollectionByNameOrId('places')
  places.fields.add(new SelectField({ name: 'kind', values: ['area', 'floor', 'room', 'spot'], maxSelect: 1 }))
  app.save(places)
}, (app) => {
  const places = app.findCollectionByNameOrId('places')
  places.fields.removeByName('kind')
  app.save(places)
})
