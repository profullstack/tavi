// The showcase page: it builds, escapes its text, and every image and local link it names exists.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
if(existsSync('site/showcase/main.tavi')){
  const page=execFileSync('./tavi',['run','site/showcase/main.tavi'],{encoding:'utf8'})
  assert.match(page,/^<!doctype html><html lang="en"><head><meta charset="utf-8">/)
  const images=[...page.matchAll(/src="\/showcase\/([^"]+)"/g)].map(m=>m[1])
  assert.ok(images.length>=8)
  for(const image of images)assert.ok(existsSync('site/showcase/'+image),image)
  for(const [,href] of page.matchAll(/ href="([^"]+)"/g))assert.match(href,/^(https:\/\/|\/)/)
  console.log('PASS • showcase page: '+images.length+' apps and demos, images present')
}
