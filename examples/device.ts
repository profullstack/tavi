import { screen, textInput, metric, progressBar } from 'tavi:ui'
import { words, characters } from 'tavi:text'

screen('Field notes', 'Write a headline')
const title: string = await textInput('Headline')
metric('Words', words(title))
metric('Characters', characters(title))
progressBar('80 character limit', characters(title), 80)
