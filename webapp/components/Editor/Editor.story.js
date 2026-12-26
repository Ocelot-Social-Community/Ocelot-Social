import { storiesOf } from '@storybook/vue'
import Editor from '~/components/Editor/Editor.vue'
import { OsCard } from '@ocelot-social/ui'
import helpers from '~/storybook/helpers'

// $apollo (including the embed-preview query) is mocked globally in storybook/helpers.js — see the
// comment there for why it isn't set up per-file.
helpers.init()

const users = [
  { id: 1, slug: 'peter' },
  { id: 2, slug: 'sandra' },
  { id: 3, slug: 'jane' },
]

storiesOf('Editor', module)
  .addDecorator((storyFn) => {
    const ctx = storyFn()
    return {
      components: { ctx, OsCard },
      template: `
        <os-card style="width: 50%; min-width: 500px; margin: 0 auto;">
          <ctx />
        </os-card>
      `,
    }
  })
  .addDecorator(helpers.layout)
  .add('Empty', () => ({
    components: { Editor },
    store: helpers.store,
    data: () => ({
      users,
    }),
    template: `<editor :mention-suggestions="() => users" />`,
  }))
  .add('Basic formatting', () => ({
    components: { Editor },
    store: helpers.store,
    data: () => ({
      users,
      content: `
        <h3>Basic formatting</h3>
        <p>
          Here is some <em>italic</em>, <b>bold</b> and <u>underline</u> text.
          <br/>
          Also do we have some <a href="https://ocelot.social">inline links</a> here.
        </p>
        <h3>Heading 3</h3>
        <p>At vero eos et accusam et justo duo dolores et ea rebum. Stet clita kasd gubergren, no sea takimata sanctus est Lorem ipsum dolor sit amet. Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy eirmod tempor invidunt ut labore et dolore magna aliquyam erat, sed diam voluptua.</p>
        <h4>Heading 4</h4>
        <p>At vero eos et accusam et justo duo dolores et ea rebum. Stet clita kasd gubergren, no sea takimata sanctus est Lorem ipsum dolor sit amet. Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy eirmod tempor invidunt ut labore et dolore magna aliquyam erat, sed diam voluptua.</p>
        <h5>Heading 5</h5>
        <p>At vero eos et accusam et justo duo dolores et ea rebum. Stet clita kasd gubergren, no sea takimata sanctus est Lorem ipsum dolor sit amet. Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy eirmod tempor invidunt ut labore et dolore magna aliquyam erat, sed diam voluptua.</p>

        <h3>Unordered List</h3>
        <ul>
          <li><p>Also some list</p></li>
          <li><p>with</p></li>
          <li><p>several</p></li>
          <li>
            <p>points</p>
            <ul>
              <li>
                <p>and indentations</p>
                <p>as well as text parapgraphs</p>
                <p>At vero eos et accusam et justo duo dolores et ea rebum. Stet clita kasd gubergren, no sea takimata sanctus est Lorem ipsum dolor sit amet.</p><p>Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy eirmod tempor invidunt ut labore et dolore magna aliquyam erat, sed diam voluptua.</p>
              </li>
            </ul>
          </li>
        </ul>

        <h3>Ordered List</h3>
        <ol>
          <li>
            <p>ordered lists</p>
            <p>At vero eos et accusam et justo duo dolores et ea rebum. Stet clita kasd gubergren, no sea takimata sanctus est Lorem ipsum dolor sit amet. Lorem ipsu</p>
            <ol>
              <li>
                <p>can have indentations</p>
                <ol>
                  <li>
                    <p>and text parapgraphs, too</p>
                    <p>At vero eos et accusam et justo duo dolores et ea rebum. Stet clita kasd gubergren, no sea takimata sanctus est Lorem ipsum dolor sit amet.</p><p>Lorem ipsum dolor sit amet, consetetur sadipscing elitr, sed diam nonumy eirmod tempor invidunt ut labore et dolore magna aliquyam erat, sed diam voluptua.</p>
                  </li>
                </ol>
              </li>
            </ol>
          </li>
        </ol>
      `,
    }),
    template: `<editor :mention-suggestions="() => users" :value="content" />`,
  }))
  .add('@Mentions', () => ({
    components: { Editor },
    store: helpers.store,
    data: () => ({
      users,
      content: `
        <p>
          Here you can mention people like
          <a class="mention" data-mention-id="2" href="/profile/1" target="_blank" contenteditable="false">@sandra</a> and others.
          Try it out!
        </p>
      `,
    }),
    template: `<editor :mention-suggestions="() => users" :value="content" />`,
  }))
  .add('#Hashtags', () => ({
    components: { Editor },
    store: helpers.store,
    data: () => ({
      users,
      content: `
        <p>
          This text contains <a href="#" class="hashtag">#hashtags</a> for projects like <a href="https://ocelot.social" class="hashtag">#ocelot-social</a>
          Try to add more by typing #.
        </p>
      `,
    }),
    template: `<editor :mention-suggestions="() => users" :value="content" />`,
  }))
  .add('Embeds with iframe', () => ({
    components: { Editor },
    store: helpers.store,
    data: () => ({
      users,
      content: `
        <a class="embed" href="https://www.youtube.com/watch?v=qkdXAtO40Fo">
          <em>https://www.youtube.com/watch?v=qkdXAtO40Fo</em>
        </a>
      `,
    }),
    template: `<editor :mention-suggestions="() => users" :value="content" />`,
  }))
  // Long enough to scroll the editor's top out of sight, so the menu bar sticks. Numbered
  // paragraphs, so that a screenshot of the scrolled text says where it stands.
  .add('Sticky menu bar', () => ({
    components: { Editor },
    store: helpers.store,
    data: () => ({
      users,
      content: Array.from(
        { length: 30 },
        (_, index) =>
          `<p>Paragraph ${index + 1}: At vero eos et accusam et justo duo dolores et ea rebum. Stet clita kasd gubergren, no sea takimata sanctus est Lorem ipsum dolor sit amet.</p>`,
      ).join(''),
    }),
    template: `<editor :mention-suggestions="() => users" :value="content" />`,
  }))
  .add('Embeds with plain link', () => ({
    components: { Editor },
    store: helpers.store,
    data: () => ({
      users,
      content: `
       <a class="embed" href="https://telegram.org/">
         <em>https://telegram.org/</em>
       </a>
      `,
    }),
    template: `<editor :mention-suggestions="() => users" :value="content" />`,
  }))
