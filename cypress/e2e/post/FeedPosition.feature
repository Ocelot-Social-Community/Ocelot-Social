Feature: Coming back to the newsfeed
  As a user
  I would like to come back from a post to where I was in the newsfeed
  In order to read on from there

  Background:
    Given the following "users" are in the database:
      | slug     | email                | password | id       | name            | termsAndConditionsAgreedVersion |
      | narrator | narrator@example.org | 1234     | narrator | Nathan Narrator | 0.0.4                           |
    And there are 30 posts in the newsfeed
    And I am logged in as "narrator"

  Scenario: The back button leads to the post
    When I navigate to page "/"
    And I scroll the newsfeed to the post 20
    And I open the post 20 from the newsfeed
    And I go back in the browser
    Then the post 20 is where it was in the newsfeed
    And the post 20 is marked

  Scenario: The logo leads to the post, and from the newsfeed to its start
    When I navigate to page "/"
    And I scroll the newsfeed to the post 20
    And I open the post 20 from the newsfeed
    And I click on the logo
    Then the post 20 is where it was in the newsfeed
    And the post 20 is marked
    When I click on the logo
    Then the newsfeed is at its start
