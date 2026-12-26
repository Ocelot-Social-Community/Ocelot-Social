Feature: Upload/Delete images on posts
  As a user
  I would like to be able to add/delete an image to/from my Post
  So that I can personalize my posts

  Background:
    Given the following "users" are in the database:
      | slug     | email                | password | id             | name            | termsAndConditionsAgreedVersion |
      | narrator | narrator@example.org | 1234     | narrator       | Nathan Narrator | 0.0.4                           |
    And the following "posts" are in the database:
      | authorId | id | title              | content              | 
      | narrator | p1 | Post to be updated | successfully updated |
    And I am logged in as "narrator"
    And I navigate to page "/"

  Scenario: Create a Post with a Teaser Image
    When I click on "create post button"
    Then I wait for 750 milliseconds
    Then I should be able to "add" a teaser image
    And I add all required fields
    And I click on "save button"
    And I wait for 750 milliseconds
    Then I am on page "/post/.*/new-post"
    And I wait for 750 milliseconds
    And the post was saved successfully with the "new" teaser image

  Scenario: Update a Post to add an image
    Given I navigate to page "/post/edit/p1"
    Then I wait for 750 milliseconds
    And I should be able to "change" a teaser image
    And I click on "save button"
    Then I see a toaster with "Saved!"
    And I wait for 750 milliseconds
    And I am on page "/post/.*/post-to-be-updated"
    And I wait for 750 milliseconds
    Then the post was saved successfully with the "updated" teaser image
  
  Scenario: Add image, then add a different image
    When I click on "create post button"
    Then I wait for 750 milliseconds
    Then I should be able to "add" a teaser image
    And I should be able to "change" a teaser image
    And the first image should not be displayed anymore

  Scenario: Add image, then delete it
    When I click on "create post button"
    Then I wait for 750 milliseconds
    Then I should be able to "add" a teaser image
    Then I should be able to "remove" a teaser image
    And I add all required fields
    And I click on "save button"
    And I wait for 750 milliseconds
    Then I am on page "/post/.*/new-post"
    And I wait for 750 milliseconds
    And the "new" post was saved successfully without a teaser image

  Scenario: Delete existing image
    Given I navigate to page "/post/edit/p1"
    Then I wait for 750 milliseconds
    And my post has a teaser image
    Then I should be able to "remove" a teaser image
    And I click on "save button"
    And I wait for 750 milliseconds
    Then I am on page "/post/.*/post-to-be-updated"
    And I wait for 750 milliseconds
    And the "updated" post was saved successfully without a teaser image
  Scenario: Crop a JPEG teaser image, the crop box stays on the image
    When I click on "create post button"
    Then I wait for 750 milliseconds
    When I add the teaser image "teaser.jpg"
    And I start cropping the teaser image
    And I drag the crop box beyond the right edge of the image
    Then the crop box stays on the image
    When I "confirm" the crop
    Then the teaser image is 810 pixels wide without a black border
    When I add all required fields
    And I click on "save button"
    And I wait for 750 milliseconds
    Then I am on page "/post/.*/new-post"
    And I wait for 750 milliseconds
    And the post was saved with the teaser image "teaser", 810 pixels wide without a black border

  # #11411: on a phone the cropper was cut off by the card, below the height of the image.
  Scenario Outline: The whole crop area can be seen on a <width> by <height> screen, with "<image>"
    Given the screen is <width> by <height> pixels
    When I click on "create post button"
    Then I wait for 750 milliseconds
    When I add the teaser image "<image>"
    And I start cropping the teaser image
    Then the whole crop area can be seen

    Examples:
      | width | height | image               |
      | 320   | 568    | teaser.jpg          |
      | 375   | 667    | teaser.jpg          |
      | 768   | 1024   | teaser.jpg          |
      | 320   | 568    | teaser-portrait.jpg |
      | 375   | 667    | teaser-portrait.jpg |
      | 768   | 1024   | teaser-portrait.jpg |
      | 1280  | 800    | teaser.jpg          |

  Scenario Outline: The whole crop area can still be seen after switching from a <from> to a <to> screen
    Given the screen is <fromWidth> by <fromHeight> pixels
    When I click on "create post button"
    Then I wait for 750 milliseconds
    When I add the teaser image "<image>"
    And I start cropping the teaser image
    And the screen is <toWidth> by <toHeight> pixels
    Then the whole crop area can be seen

    Examples:
      | from    | to      | fromWidth | fromHeight | toWidth | toHeight | image               |
      | desktop | phone   | 1280      | 800        | 375     | 667      | teaser.jpg          |
      | phone   | desktop | 375       | 667        | 1280    | 800      | teaser.jpg          |
      | desktop | phone   | 1280      | 800        | 375     | 667      | teaser-portrait.jpg |

  Scenario: Cancel cropping a teaser image
    When I click on "create post button"
    Then I wait for 750 milliseconds
    When I add the teaser image "teaser.jpg"
    And I start cropping the teaser image
    And I "cancel" the crop
    Then the teaser image is 900 pixels wide without a black border

  Scenario: Crop a PNG teaser image, it stays a PNG
    When I click on "create post button"
    Then I wait for 750 milliseconds
    When I add the teaser image "humanconnection.png"
    And I start cropping the teaser image
    And I "confirm" the crop
    Then the teaser image is a PNG 557 pixels wide

  Scenario: A GIF teaser image cannot be cropped
    When I click on "create post button"
    Then I wait for 750 milliseconds
    When I add the teaser image "teaser.gif"
    Then I cannot crop the teaser image
