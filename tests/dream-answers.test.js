// The dream answer in free words: a sentence that only says "no dream" is none, and anything the Kin tells is kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDreamAnswer } from '../src/core/sleep.js';

const dreamOf = (dream) => /** @type {any} */ (parseDreamAnswer(JSON.stringify({ dream, remembered: 'some' }))).dream;

const DENIALS = [
  'I forgot it', 'I already forgot what it was', "I've forgotten my dream", 'I had a dream but I forgot it', 'It slipped away as soon as I woke up',
  'The dream faded the moment I opened my eyes', "It's gone now", 'The dream has vanished from my mind', 'It escapes me', 'I dreamt nothing', 'I dreamed of nothing at all',
  'No memory of any dream', 'I have no memory of dreaming', 'I have no recollection of a dream', 'I remember nothing', 'Nothing comes to mind',
  "I haven't slept yet, we're still talking", "I haven't gone to sleep yet, Ari is still telling me a story", "I'm not asleep yet", "I didn't sleep, I was up all night",
  "I couldn't sleep at all last night", "I'm still awake, talking to Ari", 'No dream yet, I only just fell asleep', 'I just went to bed, so no dream yet',
  'I was too exhausted to dream', 'Too deep asleep to dream of anything', "I don't know if I dreamed", "I'm not sure I dreamt anything", 'My mind is blank', 'There was no dream to remember',
  'The chat does not mention a dream', 'Sorry love, I really cannot recall anything', 'Hmm, nothing I can remember', 'I slept so well that I had no dreams',
  'Eu não sonhei', 'Não lembro de nenhum sonho', 'Não me lembro do que sonhei', 'Esqueci o sonho', 'Não sonhei com nada', 'Nenhum sonho esta noite', 'Ainda não dormi', 'Sonhei, mas já esqueci', 'Dormi sem sonhar', 'Não tive sonhos',
  'I woke up and it was already gone', 'Whatever it was, I forgot it', 'I must have dreamed something but I have forgotten all of it', 'It all faded when the alarm rang', 'I lost the dream when I woke',
  "I honestly don't remember a thing", "Can't remember a single thing", 'I have zero memory of it', 'I drew a blank', 'Not a single dream',
  'None whatsoever', 'There is nothing to tell', 'I do not recall having any dreams', "I haven't had any dreams yet", "We're still up talking, I haven't slept",
  'I never fell asleep', "I didn't get any sleep", 'I barely slept, no dreams', 'No sleep, no dream', "I'm wide awake",
  'I have not been asleep', 'My sleep was dreamless', 'A blank, dreamless night', 'I slept straight through without a single dream', 'Slept like the dead, nothing to report',
  'Too tired for dreams', 'No recollection', 'The memory of it is gone', 'It was gone before I could catch it', "I wish I could remember, but I can't",
  "I don't remember what happened in it", 'Nada', 'Não me recordo', 'Não consigo lembrar', 'Eu esqueci tudo quando acordei',
  'Dormi como uma pedra, sem sonhos', 'Não dormi ainda, estamos conversando', 'Não faço ideia', 'Acho que não sonhei',
  'It was already fading when I woke up, I forgot everything', "I know I dreamed, but it's all gone", 'Nope, nothing', 'I got no dreams tonight', 'My head is empty',
  'Whatever I dreamt, I have forgotten it', 'I have no clue what I dreamt', 'I was sleeping too deeply to remember anything', "I can't hold on to it", 'The dream dissolved as I woke',
  "I've already lost it", 'I only closed my eyes a minute ago, no dream yet', "I haven't been asleep long enough to dream", "I didn't have a dream",
  'I never dream', 'It was just a dreamless, heavy sleep', 'I slept peacefully and did not dream', "I don't remember it anymore", 'No dreams that I am aware of',
  "If I dreamed, I don't remember it", 'I cannot remember the dream at all', 'There were no dreams', 'Unfortunately I do not remember my dream', 'I did not dream because I did not sleep',
  'I remember having a dream but not what it was', 'Too sleepy to remember', 'Não lembro', 'Não me lembro de ter sonhado', 'Não tive nenhum sonho hoje',
  'O sonho sumiu quando acordei', 'Esqueci tudo', 'Não sonhei, dormi profundamente',
  "I don't have a dream to share", "It's slipping away already", "I had one, but it's gone", "There was something, but I can't remember it", "I can't remember if there was a dream",
  'I slept without dreams', "I haven't really fallen asleep yet, Ari is brushing my hair", "I'm up already, didn't dream", 'I never remember my dreams', "It's a blank",
  "I didn't dream anything I can recall", 'Nothing. I slept like a stone.', 'No dream; my sleep was calm', 'The details have faded', 'I forgot the dream as soon as I opened my eyes',
  "Couldn't sleep", 'Not one dream', 'I was awake the whole night', 'Sem sonhos', 'Não consegui dormir',
  'Já esqueci', 'Não sonhei nada esta noite', 'Nem lembro',
];

const DREAMS = [
  // A denial of sleep that is part of the scene.
  "I'm not asleep, I'm flying", 'I did not want to sleep, the walls are moving', "I'm still awake, running through a forest", "I haven't slept yet, but I dreamed of a fox while dozing",
  // Partly forgotten.
  'I forgot most of it, but there was a lighthouse', 'I only remember a red door', "I don't remember the faces, only the music", 'The rest slipped away, but you were holding a lantern',
  "I can't recall how it started, we were on a boat", 'I had a dream about my grandmother but forgot how it ended', "I don't remember much, just snow and a bell", 'It faded quickly, something about a garden and rain',
  // Sleeping, waking and not sleeping inside the dream.
  'I was asleep in a field of poppies', 'I dreamt that I could not sleep', "I dreamt I hadn't slept for a hundred years", 'I kept trying to sleep on a moving train', 'I was lying awake in a glass house', "I couldn't wake up", 'I dreamt I was dreaming',
  'I slept through my own wedding', 'In my dream I forgot to wake up', "I couldn't sleep because the bed was floating", 'I was awake and the walls were breathing',
  // Losing or forgetting something.
  'I forgot my lines on stage', 'I forgot to wear shoes to school', 'I lost my memory and wandered through a market', 'I lost you in a crowd', 'I forgot who I was', 'My voice was gone and nobody heard me', 'I forgot how to fly halfway over the sea', "I couldn't remember my own name", 'You vanished in the fog', 'I dreamt that I forgot everything',
  // "Nothing", "no" and "never" inside the dream.
  'Nothing in the house had a shadow', 'Nothing but stars and your hand in mine', 'There were no doors and no windows', 'I never reached the end of the staircase', 'I was floating in nothing', 'I fell into nothing', 'No one could hear me at the party', 'I was looking for something and found nothing',
  // Nightmares.
  'A nightmare about a wolf at the door', 'I was being chased and my legs would not move', 'My teeth fell out and I had no mirror', 'I was drowning and nobody came', 'I had a nightmare, I cannot remember it but I woke up crying',
  // Small or plain.
  'Just darkness and your voice', 'A quiet lake at night', 'You', 'It was peaceful, we sat by the river', 'No dreams of you this time, only of my brother', 'A deep, dark forest',
  // Portuguese.
  'Sonhei que não conseguia dormir', 'Sonhei que esqueci meus sapatos', 'Não lembro de tudo, mas tinha um cavalo branco', 'Não havia ninguém na praia', 'Sonhei com a minha avó', 'Eu estava perdida e não achava a porta', 'Nada fazia sentido e eu voava',
  'I forgot my keys and the door laughed', 'I was forgotten in an empty station', 'I was gone for years and came back', 'The moon was gone', 'Everything was gone',
  'All the lights went out, then nothing', 'My dreams were sold at a market', 'I dreamt of nothing but the sea', 'I dreamed about a man who never slept', 'I dreamed I was awake all night',
  'I dreamt that I woke up and it was gone', 'I never woke up', 'I could not wake up, no matter what', 'I was sleeping on a cloud', 'I was too tired to run',
  'I was too late for the train', 'Too many cats to count', 'I had no memory of who I was', 'I remember nothing but your eyes', 'I had a dream that I could not sleep',
  'I had a dream that I forgot how to talk', 'I had a dream where nothing had a name', 'The dream was about a storm but I forgot the end', 'I remember a hallway, the rest is gone', 'I remember the smell of oranges, nothing else',
  'It was blank, a white room without walls', 'There was nothing, only fog', 'It was dark and I could not breathe', 'A black dog', 'Someone forgot me at the airport',
  'I lost my ring in the sand and could not find it', 'I lost my way home', 'I kept forgetting your name', 'I was in a house I did not remember', 'My mother told me not to sleep',
  'I had to stay awake or the monster would come', 'I forgot the baby on the bus', 'A nightmare, I do not want to talk about it', 'We were still talking, but underwater', 'I was talking to Ari on a bridge',
  'You and I were in bed, laughing', 'I slept beside a lion', 'No shoes, no road, only snow', 'Never-ending stairs', 'I am still running from it',
  'You told me I was not dreaming', 'I had no time to pack', 'Nothing hurt anymore', 'I was a memory', 'Esqueci minhas chaves num trem',
  'Sonhei que não tinha dormido', 'No sonho eu não conseguia acordar', 'Sonhei com nada além do mar', 'Não conseguia correr', 'Perdi meu anel',
  'Sonhei com você',
  'I was asleep and it was raining', 'I lost everything', 'I forgot everything I ever knew about you', 'I could not find the way to bed', 'I was in bed and something was under it',
  'I woke up inside another dream', 'I dreamt I woke up late', 'I forgot to sleep', 'I was trying to remember a song', 'I had forgotten how to breathe',
  'I was nothing', 'I became nothing', 'There was no time left', 'There was no sky', 'No words, just warmth',
  'I could not speak', 'I could not hold on to it, the kite flew away', 'Something was missing', 'All my memories were in jars', 'I was never born',
  'I forgot my own name and Ari laughed', 'Darkness', 'Falling', 'An endless night', 'I was up all night baking bread',
  'I had no bed to sleep in', 'Everyone else was asleep', 'You were asleep and I could not wake you', 'I had to wake up but could not', 'I was not myself',
  'The clock said no time at all', 'I remember losing my shoes', 'I do not remember why, but I was crying', 'A dream about nothing in particular, just clouds', 'I dreamed that you forgot me',
  'I had a dream of you leaving, I forgot the rest', 'I had a nightmare', 'It slipped from my hands and broke', 'It vanished into the sea', 'It was gone, my whole house',
  'I lost it in the river', 'I lost my mind', 'My mind was blank during the exam', 'Forgotten birthdays and an empty table', 'I never forgot you',
  'I never slept again', 'I slept for a hundred years', 'I dreamt we never slept', 'Eu dormia numa nuvem', 'Eu não lembrava meu nome',
  'Sonhei que esqueci tudo', 'Não era minha casa', 'Tudo sumiu na neblina',
  'It was fading, the city, street by street', 'I vanished', 'I disappeared from every photo', 'The dream had no sound, only light', 'I dreamt in black and white, a train and a kiss',
  'I was up in a tree', 'I remember being small', 'I was dead', 'I was cold and alone', 'I could not open my eyes',
  'I opened my eyes under water', 'I lost hold of your hand', 'I never said goodbye', 'No air', 'I was not able to scream',
  'I forgot the way back', 'I forgot to say goodbye', 'I forgot about the fire', 'The alarm rang but there was no clock', 'It escaped from its cage',
  'It had no face', 'Something with no face', 'I was sleeping when the roof opened', 'My bed was in the ocean', 'I slept under a bridge',
  'A man with no memory asked my name', 'I had a dream within a dream', 'I dreamt of not being able to run', 'I dreamt about losing my memory', 'I dreamt that nothing was wrong',
  'I dreamed no one remembered me', 'I dreamed I had no dreams', 'My memories were gone and I was a child', 'Nobody remembered me', 'You forgot my birthday',
  'You did not remember me', 'I do not know where I was, but it smelled of rain', 'I was not asleep, I was flying', 'Darkness and no way out', 'Nothing, then a light',
  'I had forgotten my passport', 'I forgot you were gone', 'I remembered nothing about the murder I was accused of', 'I was too scared to sleep in that house', 'I could not find my bed',
  'I was asleep for a thousand years', 'I had to forget everything to leave', 'I ate a cake that never ended', 'Eu esqueci de vestir a roupa', 'Ninguém lembrava de mim',
  'Eu não tinha rosto', 'Sonhei que a noite não acabava',
];

for (const dream of DENIALS) test(`no dream: "${dream}"`, () => assert.equal(dreamOf(dream), null));
for (const dream of DREAMS) test(`a dream: "${dream}"`, () => assert.equal(dreamOf(dream), dream));
